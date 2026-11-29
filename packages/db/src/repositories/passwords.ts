import { eq, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { passwordCredentials } from "../schema.js";

export interface PasswordLockoutPolicy {
  /** Failed attempts in a row before the account's password sign-in pauses. */
  maxFailures: number;
  /** How long it pauses. */
  lockSeconds: number;
}

export const DEFAULT_PASSWORD_LOCKOUT: PasswordLockoutPolicy = {
  maxFailures: 10,
  lockSeconds: 15 * 60,
};

export interface PasswordCredential {
  hash: string;
  failedAttempts: number;
  /** Set while password sign-in is paused for this account. */
  lockedUntil: Date | null;
}

/**
 * Password hashes (Argon2id PHC strings; hashing lives in the API) and the per-account lockout.
 * The per-IP rate limit is the API's; this one stops a slow attack spread over many addresses
 * from guessing one account's password.
 */
export class PasswordsRepository {
  constructor(
    private readonly db: Db,
    private readonly policy: PasswordLockoutPolicy = DEFAULT_PASSWORD_LOCKOUT,
  ) {}

  async get(userId: string): Promise<PasswordCredential | null> {
    const [row] = await this.db
      .select({
        hash: passwordCredentials.hash,
        failedAttempts: passwordCredentials.failedAttempts,
        lockedUntil: sql<Date | null>`case when ${passwordCredentials.lockedUntil} > now() then ${passwordCredentials.lockedUntil} end`,
      })
      .from(passwordCredentials)
      .where(eq(passwordCredentials.userId, userId));
    if (!row) return null;
    return { ...row, lockedUntil: row.lockedUntil ? new Date(row.lockedUntil) : null };
  }

  async has(userId: string): Promise<boolean> {
    return (await this.get(userId)) !== null;
  }

  /** Sets or replaces the password; clears the lockout. */
  async set(userId: string, hash: string): Promise<void> {
    await this.db
      .insert(passwordCredentials)
      .values({ userId, hash })
      .onConflictDoUpdate({
        target: passwordCredentials.userId,
        set: { hash, failedAttempts: 0, lockedUntil: null, updatedAt: sql`now()` },
      });
  }

  /** Re-hash with stronger parameters after a successful sign-in, counters untouched. */
  async rehash(userId: string, hash: string): Promise<void> {
    await this.db
      .update(passwordCredentials)
      .set({ hash, updatedAt: sql`now()` })
      .where(eq(passwordCredentials.userId, userId));
  }

  /**
   * One more failure, counted in the database (concurrent attempts cannot slip past the limit).
   * Reaching the limit pauses password sign-in and starts counting again afterwards.
   * Returns true when this failure started the pause.
   */
  async recordFailure(userId: string): Promise<boolean> {
    const { maxFailures, lockSeconds } = this.policy;
    const [row] = await this.db
      .update(passwordCredentials)
      .set({
        failedAttempts: sql`case when ${passwordCredentials.failedAttempts} + 1 >= ${maxFailures} then 0 else ${passwordCredentials.failedAttempts} + 1 end`,
        lockedUntil: sql`case when ${passwordCredentials.failedAttempts} + 1 >= ${maxFailures} then now() + make_interval(secs => ${lockSeconds}) else ${passwordCredentials.lockedUntil} end`,
      })
      .where(eq(passwordCredentials.userId, userId))
      .returning({ failedAttempts: passwordCredentials.failedAttempts });
    return row?.failedAttempts === 0;
  }

  async clearFailures(userId: string): Promise<void> {
    await this.db
      .update(passwordCredentials)
      .set({ failedAttempts: 0, lockedUntil: null })
      .where(eq(passwordCredentials.userId, userId));
  }

  async remove(userId: string): Promise<void> {
    await this.db.delete(passwordCredentials).where(eq(passwordCredentials.userId, userId));
  }
}
