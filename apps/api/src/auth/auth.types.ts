import type { Role } from "@activen/db";
import type { Request } from "express";

/** The authenticated caller, attached to the request by the auth guard. */
export interface AuthContext {
  userId: string;
  sessionId: string;
  roles: Role[];
  /** When this session started and when a passkey was last verified in it. */
  sessionCreatedAt: Date;
  verifiedAt: Date | null;
}

/**
 * A sensitive action needs fresh proof: `step_up_required` (verify a passkey) or
 * `reauth_required` (sign in again; the account has no passkey yet).
 */
export class StepUpRequiredError extends Error {
  constructor(public readonly code: "step_up_required" | "reauth_required") {
    super(code === "step_up_required" ? "Confirm with your passkey" : "Sign in again to continue");
    this.name = "StepUpRequiredError";
  }
}

/** Seconds since a moment (Infinity when it never happened). */
export const ageSeconds = (at: Date | null) =>
  at ? (Date.now() - at.getTime()) / 1000 : Number.POSITIVE_INFINITY;

export interface AppRequest extends Request {
  auth?: AuthContext;
}
