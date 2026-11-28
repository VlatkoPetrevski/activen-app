import { describe, expect, it } from "vitest";
import { AuthError, ConflictError, NotFoundError } from "../src/errors.js";
import { createUser, useDatabase } from "./helpers.js";

const { database, repos } = useDatabase();

const key = (credentialId: string) => ({
  credentialId,
  publicKey: Buffer.from([1, 2, 3]),
  counter: 0,
  transports: ["internal"],
  deviceType: "multiDevice",
  backedUp: true,
  name: "  iPhone  ",
});

describe("passkeys and two-step sign-in", () => {
  it("adds, finds, renames and removes passkeys; the last one stays while two-step is on", async () => {
    const u = await createUser(repos());
    const sec = repos().security;
    await expect(sec.setRequirePasskey(u.id, true)).rejects.toBeInstanceOf(ConflictError);
    const a = await sec.addPasskey(u.id, key("cred-a"));
    expect(a).toMatchObject({ name: "iPhone", counter: 0, backedUp: true });
    await expect(sec.addPasskey(u.id, key("cred-a"))).rejects.toBeInstanceOf(ConflictError);
    expect((await sec.passkeyByCredential("cred-a"))?.userId).toBe(u.id);
    expect(await sec.passkeyByCredential("nope")).toBeNull();
    await sec.touchPasskey(a.id, 5);
    await sec.renamePasskey(u.id, a.id, "MacBook");
    expect((await sec.passkeys(u.id))[0]).toMatchObject({ name: "MacBook", counter: 5 });
    expect((await sec.passkeys(u.id))[0]?.lastUsedAt).not.toBeNull();

    await sec.setRequirePasskey(u.id, true);
    expect(await sec.requirePasskey(u.id)).toBe(true);
    await expect(sec.removePasskey(u.id, a.id)).rejects.toBeInstanceOf(ConflictError);
    const b = await sec.addPasskey(u.id, key("cred-b"));
    await sec.removePasskey(u.id, a.id);
    // Not someone else's.
    const other = await createUser(repos(), "Друг");
    await expect(sec.removePasskey(other.id, b.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(sec.renamePasskey(other.id, b.id, "x")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("uses a challenge once, only for its purpose and before it expires", async () => {
    const u = await createUser(repos());
    const sec = repos().security;
    const id = await sec.createChallenge({ purpose: "register", challenge: "c1", userId: u.id });
    await expect(sec.consumeChallenge({ id }, "sign_in")).rejects.toBeInstanceOf(AuthError);
    expect(await sec.consumeChallenge({ id }, "register")).toMatchObject({
      challenge: "c1",
      userId: u.id,
    });
    await expect(sec.consumeChallenge({ id }, "register")).rejects.toBeInstanceOf(AuthError);

    await sec.createChallenge({
      purpose: "mfa",
      challenge: "c2",
      userId: u.id,
      bindingHash: "h",
      method: "email",
    });
    expect(await sec.consumeChallenge({ bindingHash: "h" }, "mfa")).toMatchObject({
      method: "email",
    });

    const old = await sec.createChallenge({ purpose: "sign_in", challenge: "c3" });
    await database().pool.query(
      "update auth_challenges set expires_at = now() - interval '2 days' where id = $1",
      [old],
    );
    await expect(sec.consumeChallenge({ id: old }, "sign_in")).rejects.toBeInstanceOf(AuthError);
    expect(await sec.purgeChallenges()).toBe(1);
  });

  it("keeps the person's security events, newest first", async () => {
    const u = await createUser(repos());
    const sec = repos().security;
    await sec.record(u.id, "sign_in", { method: "google" });
    await sec.record(u.id, "passkey_added", { name: "iPhone" });
    const events = await sec.events(u.id);
    expect(events.map((e) => e.action)).toEqual(["passkey_added", "sign_in"]);
    expect(events[1]?.details).toEqual({ method: "google" });
  });

  it("records how a session started and when a passkey was last verified", async () => {
    const u = await createUser(repos());
    const plain = await repos().sessions.create(u.id, "UA", { amr: ["email"] });
    expect(await repos().sessions.state(plain.sessionId)).toMatchObject({
      amr: ["email"],
      verifiedAt: null,
    });
    await repos().sessions.markVerified(u.id, plain.sessionId);
    const after = await repos().sessions.state(plain.sessionId);
    expect(after?.verifiedAt).toBeInstanceOf(Date);
    expect([...(after?.amr ?? [])].sort()).toEqual(["email", "passkey"]);
    const strong = await repos().sessions.create(u.id, null, { amr: ["passkey"], verified: true });
    expect((await repos().sessions.state(strong.sessionId))?.verifiedAt).toBeInstanceOf(Date);
    await repos().sessions.revoke(u.id, strong.sessionId);
    expect(await repos().sessions.state(strong.sessionId)).toBeNull();
  });
});
