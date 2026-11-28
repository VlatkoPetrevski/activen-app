import { AuthError, ConflictError, type PasskeyRow, type Repositories } from "@activen/db";
import { Inject, Injectable } from "@nestjs/common";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { createHash, randomBytes } from "node:crypto";
import type { AppConfig } from "../config.js";
import { APP_CONFIG, REPOSITORIES } from "../tokens.js";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");

/** A one-time token the client holds between the first and the second step of a sign-in. */
export const newSecondStepToken = () => randomBytes(32).toString("base64url");

/**
 * WebAuthn (passkeys) with @simplewebauthn/server: options with a one-time challenge stored
 * server-side, verification of the browser's answer against our origins and RP ID, user
 * verification (biometrics or PIN) always required. Only public keys are stored.
 */
@Injectable()
export class PasskeyService {
  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get rpID() {
    return this.config.WEBAUTHN_RP_ID;
  }

  private get origins() {
    return this.config.WEBAUTHN_ORIGINS;
  }

  /** Options to create a passkey on this device, excluding the ones the person already has. */
  async registrationOptions(user: {
    id: string;
    email: string | null;
    displayName: string;
  }): Promise<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }> {
    const existing = await this.repos.security.passkeys(user.id);
    const options = await generateRegistrationOptions({
      rpName: this.config.WEBAUTHN_RP_NAME,
      rpID: this.rpID,
      // The handle is the account id (no personal data); the name is what the device shows.
      userID: new TextEncoder().encode(user.id),
      userName: user.email ?? user.displayName,
      userDisplayName: user.displayName,
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({
        id: p.credentialId,
        transports: p.transports as AuthenticatorTransport[],
      })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const challengeId = await this.repos.security.createChallenge({
      purpose: "register",
      challenge: options.challenge,
      userId: user.id,
    });
    return { challengeId, options };
  }

  /** Checks the new credential and stores its public key. */
  async register(
    userId: string,
    challengeId: string,
    response: RegistrationResponseJSON,
    name: string | undefined,
  ): Promise<PasskeyRow> {
    const challenge = await this.repos.security.consumeChallenge({ id: challengeId }, "register");
    if (challenge.userId !== userId) throw new AuthError("invalid");
    let result;
    try {
      result = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: this.origins,
        expectedRPID: this.rpID,
        requireUserVerification: true,
      });
    } catch {
      throw new AuthError("invalid");
    }
    if (!result.verified) throw new AuthError("invalid");
    const info = result.registrationInfo;
    return this.repos.security.addPasskey(userId, {
      credentialId: info.credential.id,
      publicKey: Buffer.from(info.credential.publicKey),
      counter: info.credential.counter,
      transports: info.credential.transports ?? [],
      deviceType: info.credentialDeviceType,
      backedUp: info.credentialBackedUp,
      // The provider's own name ("iCloud Keychain", "Google Password Manager") when known.
      name:
        name?.trim() ||
        Object.values(info.passkeyProviderMetadata?.friendlyNames ?? {})[0] ||
        "Passkey",
    });
  }

  /**
   * Options to use a passkey: any of this site's (usernameless sign-in) or, for a known person
   * (second step, step-up), only theirs.
   */
  async authenticationOptions(
    purpose: "sign_in" | "mfa" | "step_up",
    binding: { userId?: string; bindingHash?: string; method?: string } = {},
  ): Promise<{ challengeId: string; options: PublicKeyCredentialRequestOptionsJSON }> {
    const mine = binding.userId ? await this.repos.security.passkeys(binding.userId) : [];
    if (binding.userId && mine.length === 0)
      throw new ConflictError("This account has no passkey yet");
    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      userVerification: "required",
      allowCredentials: mine.map((p) => ({
        id: p.credentialId,
        transports: p.transports as AuthenticatorTransport[],
      })),
    });
    const challengeId = await this.repos.security.createChallenge({
      purpose,
      challenge: options.challenge,
      userId: binding.userId ?? null,
      bindingHash: binding.bindingHash ?? null,
      method: binding.method ?? null,
    });
    return { challengeId, options };
  }

  /**
   * Verifies a passkey answer for a challenge already taken from the store. A counter that goes
   * back means a cloned authenticator: refused.
   */
  async verify(
    challenge: { challenge: string; userId: string | null },
    response: AuthenticationResponseJSON,
  ): Promise<{ userId: string; passkey: PasskeyRow }> {
    const passkey = await this.repos.security.passkeyByCredential(response.id);
    if (!passkey) throw new AuthError("invalid");
    if (challenge.userId && passkey.userId !== challenge.userId) throw new AuthError("invalid");
    let result;
    try {
      result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: this.origins,
        expectedRPID: this.rpID,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(passkey.publicKey),
          counter: passkey.counter,
          transports: passkey.transports as AuthenticatorTransport[],
        },
      });
    } catch {
      throw new AuthError("invalid");
    }
    if (!result.verified) throw new AuthError("invalid");
    await this.repos.security.touchPasskey(passkey.id, result.authenticationInfo.newCounter);
    return { userId: passkey.userId, passkey };
  }
}
