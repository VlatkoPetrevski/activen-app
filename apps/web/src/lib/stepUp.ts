import { ApiError, type Api } from "../api/api.js";
import { confirmWithPasskey } from "./passkeys.js";

/** The server asks for proof before a sensitive change. */
export const needsStepUp = (e: unknown) => e instanceof ApiError && e.code === "step_up_required";
export const needsReauth = (e: unknown) => e instanceof ApiError && e.code === "reauth_required";

/**
 * Runs a sensitive action; when the server asks for a recent passkey check, the person confirms
 * with their passkey (fingerprint, face or PIN) and the action runs once more.
 */
export async function withStepUp<T>(api: Api, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (e) {
    if (!needsStepUp(e)) throw e;
    await confirmWithPasskey(api);
    return action();
  }
}
