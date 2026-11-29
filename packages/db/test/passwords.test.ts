import { describe, expect, it } from "vitest";
import { createRepositories } from "../src/repositories/index.js";
import { AuthError } from "../src/errors.js";
import { createUser, useDatabase } from "./helpers.js";

const { database, repos } = useDatabase();

describe("password credentials", () => {
  it("stores, replaces and removes a hash; none means no password", async () => {
    const u = await createUser(repos());
    const pw = repos().passwords;
    expect(await pw.get(u.id)).toBeNull();
    expect(await pw.has(u.id)).toBe(false);
    await pw.set(u.id, "$argon2id$v=19$m=19456,t=2,p=1$a$b");
    expect(await pw.get(u.id)).toEqual({
      hash: "$argon2id$v=19$m=19456,t=2,p=1$a$b",
      failedAttempts: 0,
      lockedUntil: null,
    });
    await pw.set(u.id, "$argon2id$second");
    expect((await pw.get(u.id))?.hash).toBe("$argon2id$second");
    await pw.rehash(u.id, "$argon2id$stronger");
    expect((await pw.get(u.id))?.hash).toBe("$argon2id$stronger");
    await pw.remove(u.id);
    expect(await pw.has(u.id)).toBe(false);
  });

  it("pauses after the limit of failures in a row, then counts again; success clears", async () => {
    const strict = createRepositories(database().db, {
      passwordLockout: { maxFailures: 3, lockSeconds: 60 },
    }).passwords;
    const u = await createUser(repos());
    await strict.set(u.id, "h");
    expect(await strict.recordFailure(u.id)).toBe(false);
    expect(await strict.recordFailure(u.id)).toBe(false);
    expect((await strict.get(u.id))?.failedAttempts).toBe(2);
    expect(await strict.recordFailure(u.id)).toBe(true); // third: paused
    const locked = await strict.get(u.id);
    expect(locked?.lockedUntil?.getTime()).toBeGreaterThan(Date.now() + 50_000);
    expect(locked?.failedAttempts).toBe(0);

    await strict.clearFailures(u.id);
    expect(await strict.get(u.id)).toMatchObject({ failedAttempts: 0, lockedUntil: null });

    // A new password also lifts a pause.
    await strict.recordFailure(u.id);
    await strict.recordFailure(u.id);
    await strict.recordFailure(u.id);
    await strict.set(u.id, "new");
    expect(await strict.get(u.id)).toMatchObject({ lockedUntil: null, failedAttempts: 0 });
  });

  it("counts concurrent failures without losing any", async () => {
    const u = await createUser(repos());
    await repos().passwords.set(u.id, "h");
    await Promise.all(Array.from({ length: 6 }, () => repos().passwords.recordFailure(u.id)));
    expect((await repos().passwords.get(u.id))?.failedAttempts).toBe(6);
  });

  it("an expired pause reads as no pause", async () => {
    const u = await createUser(repos());
    await repos().passwords.set(u.id, "h");
    await database().pool.query(
      "update password_credentials set locked_until = now() - interval '1 minute' where user_id = $1",
      [u.id],
    );
    expect((await repos().passwords.get(u.id))?.lockedUntil).toBeNull();
  });

  it("goes with the account", async () => {
    const u = await createUser(repos());
    await repos().passwords.set(u.id, "h");
    await repos().users.deleteAccount(u.id);
    const { rows } = await database().pool.query("select 1 from password_credentials");
    expect(rows).toHaveLength(0);
  });
});

describe("registration and reset tokens", () => {
  it("carry a payload, are single use and bound to their purpose", async () => {
    const t = repos().loginTokens;
    const issued = await t.issue("Nova@Example.com", "register", null, { hash: "h", coach: true });
    expect(issued?.email).toBe("nova@example.com");
    await expect(t.consume(issued!.token, "reset")).rejects.toBeInstanceOf(AuthError);
    const consumed = await t.consume(issued!.token, "register");
    expect(consumed).toEqual({
      email: "nova@example.com",
      purpose: "register",
      userId: null,
      payload: { hash: "h", coach: true },
    });
    await expect(t.consume(issued!.token, "register")).rejects.toBeInstanceOf(AuthError);

    const reset = await t.issue("nova@example.com", "reset");
    expect((await t.consume(reset!.token, "reset")).payload).toBeNull();
  });
});
