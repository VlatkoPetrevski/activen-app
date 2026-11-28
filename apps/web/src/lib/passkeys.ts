import type { PasskeyChallengeDto, SecondStepDto, SignInResponse } from "@activen/contracts";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import type { Api } from "../api/api.js";

/**
 * The device side of passkeys: the browser asks for the fingerprint, face or PIN and signs the
 * server's challenge. The demo has no server to check a signature, so it skips the browser.
 */
export const passkeysSupported = (api: Api) => api.mode === "demo" || browserSupportsWebAuthn();

const DEMO_ANSWER = { demo: true };

async function answer(api: Api, options: PasskeyChallengeDto["options"]): Promise<unknown> {
  if (api.mode === "demo") return DEMO_ANSWER;
  return startAuthentication({
    optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
  });
}

/** Sign in with a passkey alone (the device offers this site's passkeys). */
export async function signInWithPasskey(api: Api): Promise<SignInResponse> {
  const { challengeId, options } = await api.passkeyOptions();
  return api.signInWithPasskey(challengeId, await answer(api, options));
}

/** The second step after Google, Apple or the email link. */
export async function completeSecondStep(api: Api, step: SecondStepDto): Promise<SignInResponse> {
  return api.completeSecondStep(step.mfaToken, await answer(api, step.options));
}

/** Confirm it is you (step-up) before a sensitive action. */
export async function confirmWithPasskey(api: Api): Promise<void> {
  const { challengeId, options } = await api.stepUpOptions();
  await api.stepUp(challengeId, await answer(api, options));
}

/** Make a passkey on this device and save it to the account. */
export async function createPasskey(api: Api, name?: string) {
  const { challengeId, options } = await api.passkeyRegistrationOptions();
  const response =
    api.mode === "demo"
      ? DEMO_ANSWER
      : await startRegistration({
          optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
        });
  return api.addPasskey(challengeId, response, name);
}

/** The person cancelled the browser's passkey prompt (not an error to show loudly). */
export const isCancelled = (e: unknown) =>
  e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError");

export const isSecondStep = (r: SignInResponse | SecondStepDto): r is SecondStepDto =>
  "mfaRequired" in r;
