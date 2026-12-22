import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { AuthError, ConflictError, NotFoundError } from "../errors.js";
import { auditLog, authChallenges, passkeys, users } from "../schema.js";

/** WebAuthn challenges live 5 minutes and are used once. */
const CHALLENGE_TTL_SECONDS = 300;

export type ChallengePurpose = "register" | "sign_in" | "mfa" | "step_up";

export interface PasskeyRow {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: Buffer;
  counter: number;
  transports: string[];
  deviceType: string;
  backedUp: boolean;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface SecurityEvent {
  action: string;
  details: Record<string, unknown> | null;
  at: Date;
}

/** Actions recorded in the audit log and shown to the person in their security view. */
export const SECURITY_ACTIONS = [
  "sign_in",
  "passkey_added",
  "passkey_removed",
  "require_passkey_on",
  "require_passkey_off",
  "sessions_revoked",
  "password_set",
  "password_changed",
  "password_reset",
  "password_locked",
] as const;
export type SecurityAction = (typeof SECURITY_ACTIONS)[number];

/** Passkeys, one-time WebAuthn challenges, the two-step setting and the security log. */
export class SecurityRepository {
  constructor(private readonly db: Db) {}

  // --- passkeys -----------------------------------------------------------------------------------

  async passkeys(userId: string): Promise<PasskeyRow[]> {
    return this.db
      .select()
      .from(passkeys)
      .where(eq(passkeys.userId, userId))
      .orderBy(passkeys.createdAt);
  }

  async passkeyByCredential(credentialId: string): Promise<PasskeyRow | null> {
    const [row] = await this.db
      .select()
      .from(passkeys)
      .innerJoin(users, eq(users.id, passkeys.userId))
      .where(and(eq(passkeys.credentialId, credentialId), isNull(users.deletedAt)));
    return row?.passkeys ?? null;
  }

  async addPasskey(
    userId: string,
    input: {
      credentialId: string;
      publicKey: Buffer;
      counter: number;
      transports: string[];
      deviceType: string;
      backedUp: boolean;
      name: string;
    },
  ): Promise<PasskeyRow> {
    const [row] = await this.db
      .insert(passkeys)
      .values({ userId, ...input, name: input.name.trim().slice(0, 60) || "Passkey" })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new ConflictError("This passkey is already registered");
    return row;
  }

  /** After a successful assertion: the new counter and when it was used. */
  async touchPasskey(id: string, counter: number): Promise<void> {
    await this.db
      .update(passkeys)
      .set({ counter, lastUsedAt: sql`now()` })
      .where(eq(passkeys.id, id));
  }

  async renamePasskey(userId: string, id: string, name: string): Promise<void> {
    const [row] = await this.db
      .update(passkeys)
      .set({ name: name.trim().slice(0, 60) })
      .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)))
      .returning({ id: passkeys.id });
    if (!row) throw new NotFoundError("passkey", id);
  }

  /** The last passkey cannot go while two-step sign-in is on (the person would be locked out). */
  async removePasskey(userId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [user] = await tx
        .select({ requirePasskey: users.requirePasskey })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      const mine = await tx
        .select({ id: passkeys.id })
        .from(passkeys)
        .where(eq(passkeys.userId, userId));
      if (!mine.some((p) => p.id === id)) throw new NotFoundError("passkey", id);
      if (user?.requirePasskey && mine.length === 1)
        throw new ConflictError("Turn off two-step sign-in before removing the last passkey");
      await tx.delete(passkeys).where(eq(passkeys.id, id));
    });
  }

  async requirePasskey(userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ v: users.requirePasskey })
      .from(users)
      .where(eq(users.id, userId));
    return row?.v ?? false;
  }

  /** Two-step sign-in needs at least one passkey. */
  async setRequirePasskey(userId: string, on: boolean): Promise<void> {
    if (on && (await this.passkeys(userId)).length === 0)
      throw new ConflictError("Add a passkey before turning on two-step sign-in");
    await this.db.update(users).set({ requirePasskey: on }).where(eq(users.id, userId));
  }

  // --- challenges ---------------------------------------------------------------------------------

  async createChallenge(input: {
    purpose: ChallengePurpose;
    challenge: string;
    userId?: string | null;
    bindingHash?: string | null;
    method?: string | null;
  }): Promise<string> {
    const [row] = await this.db
      .insert(authChallenges)
      .values({
        purpose: input.purpose,
        challenge: input.challenge,
        userId: input.userId ?? null,
        bindingHash: input.bindingHash ?? null,
        method: input.method ?? null,
        expiresAt: sql`now() + make_interval(secs => ${CHALLENGE_TTL_SECONDS})`,
      })
      .returning({ id: authChallenges.id });
    if (!row) throw new Error("insert auth_challenges returned no row");
    return row.id;
  }

  /**
   * Takes a challenge for one use: it must exist, be unused, unexpired and of this purpose (and,
   * when given, bound to this hash). Used or not, a challenge is never accepted twice.
   */
  async consumeChallenge(
    where: { id: string } | { bindingHash: string },
    purpose: ChallengePurpose,
  ): Promise<{ challenge: string; userId: string | null; method: string | null }> {
    const [row] = await this.db
      .update(authChallenges)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          "id" in where
            ? eq(authChallenges.id, where.id)
            : eq(authChallenges.bindingHash, where.bindingHash),
          eq(authChallenges.purpose, purpose),
          isNull(authChallenges.usedAt),
          gt(authChallenges.expiresAt, sql`now()`),
        ),
      )
      .returning({
        challenge: authChallenges.challenge,
        userId: authChallenges.userId,
        method: authChallenges.method,
      });
    if (!row) throw new AuthError("invalid");
    return row;
  }

  /** Housekeeping: challenges older than a day. */
  async purgeChallenges(): Promise<number> {
    const rows = await this.db
      .delete(authChallenges)
      .where(sql`${authChallenges.expiresAt} < now() - interval '1 day'`)
      .returning({ id: authChallenges.id });
    return rows.length;
  }

  // --- security log -------------------------------------------------------------------------------

  async record(
    userId: string,
    action: SecurityAction,
    details: Record<string, unknown> | null = null,
  ): Promise<void> {
    await this.db
      .insert(auditLog)
      .values({ actorId: userId, subjectUserId: userId, action, details });
  }

  /** The person's own recent security events, newest first. */
  async events(userId: string, limit = 20): Promise<SecurityEvent[]> {
    const rows = await this.db
      .select({ action: auditLog.action, details: auditLog.details, at: auditLog.at })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.subjectUserId, userId),
          sql`${auditLog.action} = any(string_to_array(${SECURITY_ACTIONS.join(",")}, ','))`,
        ),
      )
      .orderBy(desc(auditLog.at))
      .limit(limit);
    return rows.map((r) => ({
      action: r.action,
      details: (r.details as Record<string, unknown> | null) ?? null,
      at: r.at,
    }));
  }
}
