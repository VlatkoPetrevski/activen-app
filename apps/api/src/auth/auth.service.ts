import { AuthError, ValidationError, type Repositories, type User } from "@activen/db";
import { passwordProblems } from "@activen/domain";
import { createTranslator, negotiateLocale } from "@activen/i18n";
import { Inject, Injectable } from "@nestjs/common";
import type { AppConfig } from "../config.js";
import {
  APP_CONFIG,
  ID_TOKEN_VERIFIER,
  MAILER,
  PASSWORD_HASHER,
  REPOSITORIES,
  TOKEN_SERVICE,
} from "../tokens.js";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import { describeDevice } from "./device.js";
import type { IdProvider, IdTokenVerifier } from "./id-token.verifier.js";
import type { Mailer } from "./mailer.js";
import type { PasswordHasher } from "./password.hasher.js";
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

type Method = "google" | "apple" | "email" | "passkey" | "password";

export interface RefreshResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const LOGIN_LINK_MINUTES = 15;

/**
 * Checked when the address has no password, so an unknown address costs the same time as a
 * wrong password (no account discovery by timing). A real Argon2id hash of a random value.
 */
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$4BUB3GVnvBUE7r+eqb/cSQ$5fE3p29LNeMpVCpjTT9BkTRVbSYezBhHUgGFjhYyHoY";

/** What a confirmed registration creates (kept in the registration token until then). */
interface PendingAccount {
  hash: string;
  displayName: string;
  coach: boolean;
  locale: string | null;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(TOKEN_SERVICE) private readonly tokens: TokenService,
    @Inject(ID_TOKEN_VERIFIER) private readonly idTokens: IdTokenVerifier,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PasskeyService) private readonly passkeys: PasskeyService,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  private isAdminEmail(email: string): boolean {
    return this.config.ADMIN_EMAILS.some((e) => e.toLowerCase() === email);
  }

  providers(): Record<IdProvider | "email" | "password", boolean> {
    return {
      google: this.idTokens.enabled("google"),
      apple: this.idTokens.enabled("apple"),
      email: true,
      password: true,
    };
  }

  // --- passwords (ADR-0010 addendum, 29.11.2026) --------------------------------------------------

  /** 422 with the reasons, so the form can say what to change. */
  private checkPassword(password: string, email: string): void {
    const problems = passwordProblems(password, email);
    if (problems.length) throw new ValidationError("weak_password", { password: problems });
  }

  /**
   * Sign-up with email and password. The account is created only when the address is confirmed
   * through the emailed link, so nobody can open an account on someone else's address. The
   * answer is the same whether the address is free, already has an account or hit the hourly
   * limit; an existing owner gets an email saying so, with a link to set a password.
   */
  async register(
    input: {
      email: string;
      password: string;
      displayName?: string | undefined;
      coach: boolean;
      locale?: string | undefined;
    },
    acceptLanguage?: string,
  ): Promise<void> {
    const email = input.email.trim().toLowerCase();
    this.checkPassword(input.password, email);
    // Hash in both branches: the answer takes as long whether or not the address is taken.
    const hash = await this.hasher.hash(input.password);
    const locale = negotiateLocale({
      userPreference: input.locale ?? null,
      acceptLanguage: acceptLanguage ?? null,
    });
    const { t } = createTranslator(locale);
    const owner = await this.repos.users.findIdByEmail(email);
    if (owner) {
      const issued = await this.repos.loginTokens.issue(email, "reset");
      if (!issued) return;
      const providers = (await this.repos.users.identities(owner))
        .map((i) => t(`email.method.${i.provider}` as "email.method.google"))
        .concat((await this.repos.passwords.has(owner)) ? [t("email.method.password")] : []);
      await this.mailer.send({
        to: issued.email,
        subject: t("email.registerExists.subject"),
        text: t("email.registerExists.body", {
          providers: [...new Set(providers)].join(", "),
          url: this.webUrl("auth/reset", issued.token),
        }),
      });
      return;
    }
    const pending: PendingAccount = {
      hash,
      displayName: input.displayName?.trim() ?? "",
      coach: input.coach,
      locale: input.locale ?? null,
    };
    const issued = await this.repos.loginTokens.issue(email, "register", null, { ...pending });
    if (!issued) return;
    await this.mailer.send({
      to: issued.email,
      subject: t("email.register.subject"),
      text: t("email.register.body", {
        url: this.webUrl("auth/confirm", issued.token),
        minutes: LOGIN_LINK_MINUTES,
      }),
    });
  }

  /** The emailed confirmation: creates the account (or, if one appeared meanwhile, signs in). */
  async confirmRegistration(token: string, userAgent: string | null): Promise<SignInOutcome> {
    const { email, payload } = await this.repos.loginTokens.consume(token, "register");
    const pending = payload as PendingAccount;
    const { user, created } = await this.repos.users.findOrCreateByIdentity({
      provider: "email",
      subject: email,
      email,
      displayName: pending.displayName,
      // A coach trains too (onboarding keeps "athlete" on); the coach panel opens first.
      ...(pending.coach ? { roles: ["athlete", "coach"] as const } : {}),
    });
    // The mailbox is the recovery channel: confirming it may set a password on an account that
    // has none. An existing password is never replaced this way (that is what reset is for).
    if (created || !(await this.repos.passwords.has(user.id))) {
      await this.repos.passwords.set(user.id, pending.hash);
      await this.repos.security.record(user.id, "password_set", {});
    }
    if (created && pending.locale) {
      const settings = await this.repos.settings.get(user.id);
      await this.repos.settings.save(user.id, { ...settings, locale: pending.locale });
    }
    return this.firstStepDone(user, created, userAgent, "password");
  }

  /**
   * Email and password. Every failure answers the same 401 `invalid_credentials`: unknown address,
   * wrong password, an account without a password, or a paused account (its owner is emailed).
   */
  async signInWithPassword(
    input: { email: string; password: string },
    userAgent: string | null,
  ): Promise<SignInOutcome> {
    const email = input.email.trim().toLowerCase();
    const userId = await this.repos.users.findIdByEmail(email);
    const credential = userId ? await this.repos.passwords.get(userId) : null;
    if (!userId || !credential || credential.lockedUntil) {
      await this.hasher.verify(DUMMY_HASH, input.password);
      throw new AuthError("invalid_credentials");
    }
    if (!(await this.hasher.verify(credential.hash, input.password))) {
      if (await this.repos.passwords.recordFailure(userId)) await this.lockedNotice(userId);
      throw new AuthError("invalid_credentials");
    }
    await this.repos.passwords.clearFailures(userId);
    if (this.hasher.needsRehash(credential.hash))
      await this.repos.passwords.rehash(userId, await this.hasher.hash(input.password));
    return this.firstStepDone(await this.repos.users.get(userId), false, userAgent, "password");
  }

  /** "Forgot password": a reset link if the address has an account; the same answer either way. */
  async sendPasswordReset(email: string, language: { locale?: string; acceptLanguage?: string }) {
    const normalized = email.trim().toLowerCase();
    const owner = await this.repos.users.findIdByEmail(normalized);
    if (!owner) return;
    const issued = await this.repos.loginTokens.issue(normalized, "reset");
    if (!issued) return;
    const { t } = createTranslator(
      negotiateLocale({
        userPreference: language.locale ?? null,
        acceptLanguage: language.acceptLanguage ?? null,
      }),
    );
    await this.mailer.send({
      to: issued.email,
      subject: t("email.reset.subject"),
      text: t("email.reset.body", {
        url: this.webUrl("auth/reset", issued.token),
        minutes: LOGIN_LINK_MINUTES,
      }),
    });
  }

  /**
   * Sets a new password from the emailed link, signs every device out (whoever knew the old one
   * loses access) and signs this one in, through the passkey step if the account asks for it.
   */
  async resetPassword(
    input: { token: string; password: string },
    userAgent: string | null,
  ): Promise<SignInOutcome> {
    const { email } = await this.repos.loginTokens.consume(input.token, "reset");
    // Check before using up nothing else: a weak password leaves the link spent, so ask for a
    // new link (the form checks the rules as the person types, so this is rare).
    this.checkPassword(input.password, email);
    const userId = await this.repos.users.findIdByEmail(email);
    if (!userId) throw new AuthError("invalid");
    await this.repos.passwords.set(userId, await this.hasher.hash(input.password));
    await this.repos.sessions.revokeAll(userId, undefined, "password_reset");
    await this.repos.security.record(userId, "password_reset", {});
    return this.firstStepDone(await this.repos.users.get(userId), false, userAgent, "password");
  }

  /**
   * Signed in: changes the password (the current one must be given) or, for an account without
   * one, sets it. Every other device is signed out. A wrong current password counts towards the
   * lockout like a failed sign-in and answers 401 `invalid_credentials`.
   */
  async changePassword(
    userId: string,
    sessionId: string,
    input: { current?: string | undefined; password: string },
  ): Promise<void> {
    const user = await this.repos.users.get(userId);
    const credential = await this.repos.passwords.get(userId);
    if (credential) {
      if (credential.lockedUntil || !input.current) throw new AuthError("invalid_credentials");
      if (!(await this.hasher.verify(credential.hash, input.current))) {
        if (await this.repos.passwords.recordFailure(userId)) await this.lockedNotice(userId);
        throw new AuthError("invalid_credentials");
      }
    }
    this.checkPassword(input.password, user.email ?? "");
    await this.repos.passwords.set(userId, await this.hasher.hash(input.password));
    await this.repos.sessions.revokeAll(userId, sessionId, "password_changed");
    await this.repos.security.record(userId, credential ? "password_changed" : "password_set", {});
  }

  /** True when the account has a password (the profile offers "change" instead of "set"). */
  async hasPassword(userId: string): Promise<boolean> {
    return (await this.repos.passwords.get(userId)) !== null;
  }

  private webUrl(path: string, token: string): string {
    const url = new URL(path, this.config.PUBLIC_WEB_URL.replace(/\/?$/, "/"));
    url.hash = `token=${token}`; // fragment: never sent to servers or written to access logs
    return url.toString();
  }

  private async lockedNotice(userId: string): Promise<void> {
    await this.repos.security.record(userId, "password_locked", {});
    const user = await this.repos.users.get(userId);
    if (!user.email) return;
    try {
      const settings = await this.repos.settings.get(userId);
      const { t } = createTranslator(
        negotiateLocale({ userPreference: settings.locale, acceptLanguage: null }),
      );
      await this.mailer.send({
        to: user.email,
        subject: t("email.locked.subject"),
        text: t("email.locked.body", {
          count: this.config.PASSWORD_MAX_FAILURES,
          minutes: Math.round(this.config.PASSWORD_LOCK_SECONDS / 60),
          url: new URL("auth/forgot", this.config.PUBLIC_WEB_URL.replace(/\/?$/, "/")).toString(),
        }),
      });
    } catch {
      // Best effort, like the sign-in alert.
    }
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
