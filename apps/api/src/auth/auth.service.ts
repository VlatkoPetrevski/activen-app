import { AuthError, type Repositories, type User } from "@activen/db";
import { createTranslator, negotiateLocale } from "@activen/i18n";
import { Inject, Injectable } from "@nestjs/common";
import type { AppConfig } from "../config.js";
import { APP_CONFIG, ID_TOKEN_VERIFIER, MAILER, REPOSITORIES, TOKEN_SERVICE } from "../tokens.js";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import { describeDevice } from "./device.js";
import type { IdProvider, IdTokenVerifier } from "./id-token.verifier.js";
import type { Mailer } from "./mailer.js";
import { newSecondStepToken, PasskeyService, sha256 } from "./passkeys.service.js";
import type { TokenService } from "./token.service.js";

export interface SignInResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: User;
  /** The account was created by this sign-in (the client shows onboarding). */
  created: boolean;
}

/**
 * The first step (Google, Apple or email) succeeded, but the account asks for a passkey too: no
 * session yet. The client answers the options with a passkey and sends them with `mfaToken`.
 */
export interface SecondStepRequired {
  mfaRequired: true;
  mfaToken: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

export type SignInOutcome = SignInResult | SecondStepRequired;

export const isSecondStep = (r: SignInOutcome | RefreshResult): r is SecondStepRequired =>
  "mfaRequired" in r;

type Method = "google" | "apple" | "email" | "passkey";

export interface RefreshResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const LOGIN_LINK_MINUTES = 15;

@Injectable()
export class AuthService {
  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(TOKEN_SERVICE) private readonly tokens: TokenService,
    @Inject(ID_TOKEN_VERIFIER) private readonly idTokens: IdTokenVerifier,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PasskeyService) private readonly passkeys: PasskeyService,
  ) {}

  private isAdminEmail(email: string): boolean {
    return this.config.ADMIN_EMAILS.some((e) => e.toLowerCase() === email);
  }

  providers(): Record<IdProvider | "email", boolean> {
    return {
      google: this.idTokens.enabled("google"),
      apple: this.idTokens.enabled("apple"),
      email: true,
    };
  }

  async signInWithIdToken(
    provider: IdProvider,
    input: { idToken: string; nonce: string; displayName?: string | undefined },
    userAgent: string | null,
  ): Promise<SignInOutcome> {
    const identity = await this.idTokens.verify(provider, input.idToken, input.nonce);
    const { user, created } = await this.repos.users.findOrCreateByIdentity({
      provider,
      subject: identity.subject,
      email: identity.email,
      // Apple sends the name only to the client, only on the first authorization.
      displayName: identity.name ?? input.displayName ?? "",
    });
    return this.firstStepDone(user, created, userAgent, provider);
  }

  async linkIdToken(userId: string, provider: IdProvider, idToken: string, nonce: string) {
    const identity = await this.idTokens.verify(provider, idToken, nonce);
    return this.repos.users.linkIdentity(userId, {
      provider,
      subject: identity.subject,
      email: identity.email,
    });
  }

  /**
   * Sends a one-time link. The answer never says whether the address has an account or was
   * rate-limited (no account enumeration, no inbox flooding).
   */
  async sendEmailLink(
    email: string,
    language: { locale?: string | undefined; acceptLanguage?: string | undefined },
    link: { purpose: "sign_in" } | { purpose: "link"; userId: string } = { purpose: "sign_in" },
  ): Promise<void> {
    const issued = await this.repos.loginTokens.issue(
      email,
      link.purpose,
      link.purpose === "link" ? link.userId : null,
    );
    if (!issued) return;
    const locale = negotiateLocale({
      userPreference: language.locale ?? null,
      acceptLanguage: language.acceptLanguage ?? null,
    });
    const { t } = createTranslator(locale);
    const path = link.purpose === "link" ? "auth/link-email" : "auth/email";
    const url = new URL(path, this.config.PUBLIC_WEB_URL.replace(/\/?$/, "/"));
    url.hash = `token=${issued.token}`; // fragment: never sent to servers or written to access logs
    const key = link.purpose === "link" ? "email.link" : "email.signIn";
    await this.mailer.send({
      to: issued.email,
      subject: t(`${key}.subject`),
      text: t(`${key}.body`, { url: url.toString(), minutes: LOGIN_LINK_MINUTES }),
    });
  }

  async signInWithEmailToken(token: string, userAgent: string | null): Promise<SignInOutcome> {
    const { email } = await this.repos.loginTokens.consume(token, "sign_in");
    const { user, created } = await this.repos.users.findOrCreateByIdentity({
      provider: "email",
      subject: email,
      email,
      displayName: "",
    });
    return this.firstStepDone(user, created, userAgent, "email");
  }

  /** Options for signing in with a passkey alone (the device offers this site's passkeys). */
  passkeyOptions() {
    return this.passkeys.authenticationOptions("sign_in");
  }

  /** A passkey is possession and biometrics or PIN in one: enough on its own. */
  async signInWithPasskey(
    challengeId: string,
    response: AuthenticationResponseJSON,
    userAgent: string | null,
  ): Promise<SignInResult> {
    const challenge = await this.repos.security.consumeChallenge({ id: challengeId }, "sign_in");
    const { userId } = await this.passkeys.verify(challenge, response);
    const user = await this.repos.users.get(userId);
    return this.startSession(user, false, userAgent, ["passkey"]);
  }

  /** The second step of a sign-in: the passkey answer for the pending first step. */
  async completeSecondStep(
    mfaToken: string,
    response: AuthenticationResponseJSON,
    userAgent: string | null,
  ): Promise<SignInResult> {
    const challenge = await this.repos.security.consumeChallenge(
      { bindingHash: sha256(mfaToken) },
      "mfa",
    );
    const { userId } = await this.passkeys.verify(challenge, response);
    const user = await this.repos.users.get(userId);
    const first = (challenge.method ?? "email") as Method;
    return this.startSession(user, false, userAgent, [first, "passkey"]);
  }

  /** After Google, Apple or email: a session, or the passkey step when the account asks for it. */
  private async firstStepDone(
    user: User,
    created: boolean,
    userAgent: string | null,
    method: Method,
  ): Promise<SignInOutcome> {
    if (!created && (await this.repos.security.requirePasskey(user.id))) {
      const mfaToken = newSecondStepToken();
      const { options } = await this.passkeys.authenticationOptions("mfa", {
        userId: user.id,
        bindingHash: sha256(mfaToken),
        method,
      });
      return { mfaRequired: true, mfaToken, options };
    }
    return this.startSession(user, created, userAgent, [method]);
  }

  async linkEmailToken(userId: string, token: string) {
    const consumed = await this.repos.loginTokens.consume(token, "link");
    // A link token is bound to the account that requested it.
    if (consumed.userId !== userId) throw new AuthError("invalid");
    return this.repos.users.linkIdentity(userId, {
      provider: "email",
      subject: consumed.email,
      email: consumed.email,
    });
  }

  async refresh(refreshToken: string): Promise<RefreshResult> {
    const issued = await this.repos.sessions.rotate(refreshToken);
    return {
      accessToken: await this.tokens.issue({ userId: issued.userId, sessionId: issued.sessionId }),
      expiresIn: this.tokens.ttlSeconds,
      refreshToken: issued.refreshToken,
      refreshExpiresAt: issued.refreshExpiresAt,
    };
  }

  async signOut(refreshToken: string): Promise<void> {
    await this.repos.sessions.revokeByRefreshToken(refreshToken);
  }

  private async startSession(
    user: User,
    created: boolean,
    userAgent: string | null,
    amr: Method[],
  ): Promise<SignInResult> {
    // An operator listed in ADMIN_EMAILS becomes admin at sign-in (startup sync does the rest).
    const email = user.email?.toLowerCase();
    if (email && !user.roles.includes("admin") && this.isAdminEmail(email))
      user = { ...user, roles: await this.repos.users.addRole(user.id, "admin") };
    const session = await this.repos.sessions.create(user.id, userAgent, {
      amr,
      verified: amr.includes("passkey"),
    });
    const device = describeDevice(userAgent);
    await this.repos.security.record(user.id, "sign_in", { method: amr.join("+"), device });
    if (!created) await this.alert(user, device, amr);
    return {
      accessToken: await this.tokens.issue({ userId: user.id, sessionId: session.sessionId }),
      expiresIn: this.tokens.ttlSeconds,
      refreshToken: session.refreshToken,
      refreshExpiresAt: session.refreshExpiresAt,
      user,
      created,
    };
  }

  /**
   * Tells the person their account was just signed in, so a stranger's sign-in does not go
   * unnoticed. Best effort: a mail failure never blocks the sign-in.
   */
  private async alert(user: User, device: string, amr: Method[]): Promise<void> {
    if (!this.config.SIGN_IN_ALERTS || !user.email) return;
    try {
      const settings = await this.repos.settings.get(user.id);
      const locale = negotiateLocale({ userPreference: settings.locale, acceptLanguage: null });
      const { t } = createTranslator(locale);
      const time = new Intl.DateTimeFormat(locale, {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: settings.timeZone,
      }).format(new Date());
      const url = new URL("profile", this.config.PUBLIC_WEB_URL.replace(/\/?$/, "/"));
      await this.mailer.send({
        to: user.email,
        subject: t("email.newSignIn.subject"),
        text: t("email.newSignIn.body", {
          device,
          time,
          method: amr.map((m) => t(`email.method.${m}`)).join(" + "),
          url: url.toString(),
        }),
      });
    } catch {
      // The sign-in stands; the event is in the security log either way.
    }
  }
}
