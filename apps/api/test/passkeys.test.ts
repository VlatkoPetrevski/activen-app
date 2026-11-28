import type { Database } from "@activen/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DATABASE } from "../src/tokens.js";
import { signIn, startHarness, uniqueEmail, type Harness, type TestUser } from "./harness.js";
import { SoftAuthenticator } from "./soft-authenticator.js";

/**
 * Passkeys and the protections built on them: sign-in with a passkey alone, two-step sign-in,
 * step-up for sensitive actions and admin pages, sign-in alerts and security headers. A software
 * authenticator signs real WebAuthn answers, so the server's verification runs unchanged.
 */
const ORIGIN = "https://app.activen.test";
const adminEmail = uniqueEmail("ops");
let h: Harness;
let db: Database;
beforeAll(async () => {
  h = await startHarness({}, { ADMIN_EMAILS: adminEmail });
  db = h.app.get(DATABASE);
});
afterAll(() => h.close());

async function addPasskey(user: TestUser, device = new SoftAuthenticator(ORIGIN), name?: string) {
  const opts = await h.http().post("/v1/me/passkeys/options").set(user.auth).expect(200);
  expect(opts.body.options).toMatchObject({
    rp: { id: "app.activen.test", name: "ActiveN" },
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    attestation: "none",
  });
  const res = await h
    .http()
    .post("/v1/me/passkeys")
    .set(user.auth)
    .send({ challengeId: opts.body.challengeId, response: device.create(opts.body.options), name })
    .expect(201);
  return { device, passkey: res.body as { id: string; name: string } };
}

async function passkeySignIn(
  device: SoftAuthenticator,
  opts?: Parameters<SoftAuthenticator["get"]>[1],
) {
  const o = await h.http().post("/v1/auth/passkey/options").expect(200);
  return h
    .http()
    .post("/v1/auth/passkey")
    .send({
      challengeId: o.body.challengeId,
      response: device.get(o.body.options, opts),
      client: "native",
    });
}

const authOf = (body: { accessToken: string }) => ({ Authorization: `Bearer ${body.accessToken}` });

/** Makes the current session look old (a sign-in more than 10 minutes ago). */
const ageSession = (user: TestUser) =>
  db.pool.query(
    "update sessions set created_at = now() - interval '1 hour', verified_at = null where user_id = $1",
    [user.id],
  );

describe("passkeys", () => {
  it("are added after a fresh sign-in and then sign the person in on their own", async () => {
    const user = await signIn(h);
    const { device, passkey } = await addPasskey(user, undefined, "Мој телефон");
    expect(passkey.name).toBe("Мој телефон");
    const sec = await h.http().get("/v1/me/security").set(user.auth).expect(200);
    expect(sec.body.passkeys).toEqual([
      expect.objectContaining({ id: passkey.id, name: "Мој телефон", lastUsedAt: null }),
    ]);
    expect(sec.body.session.verifiedAt).not.toBeNull(); // the new passkey was just used
    expect(sec.body.events.map((e: { action: string }) => e.action)).toEqual([
      "passkey_added",
      "sign_in",
    ]);

    const res = await passkeySignIn(device);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
    const me = await h.http().get("/v1/me/security").set(authOf(res.body)).expect(200);
    expect(me.body.session.amr).toEqual(["passkey"]);
    expect(me.body.passkeys[0].lastUsedAt).not.toBeNull();
  });

  it("refuses a phishing origin, a reused challenge, missing biometrics and a cloned key", async () => {
    const user = await signIn(h);
    const { device } = await addPasskey(user);
    expect((await passkeySignIn(device, { origin: "https://activen-login.example" })).status).toBe(
      401,
    );
    expect((await passkeySignIn(device, { flags: 0x01 })).status).toBe(401); // present, not verified
    // A key that reports a lower counter than last time is a copy.
    expect((await passkeySignIn(device, { counterDelta: 5 })).status).toBe(200);
    expect((await passkeySignIn(device, { counterDelta: -2 })).status).toBe(401);
    // A challenge is good for one answer only.
    const o = await h.http().post("/v1/auth/passkey/options").expect(200);
    const answer = {
      challengeId: o.body.challengeId,
      response: device.get(o.body.options, { counterDelta: 10 }),
      client: "native",
    };
    await h.http().post("/v1/auth/passkey").send(answer).expect(200);
    await h.http().post("/v1/auth/passkey").send(answer).expect(401);
    // An unknown credential and a malformed answer.
    const stranger = new SoftAuthenticator(ORIGIN);
    const so = await h
      .http()
      .post("/v1/me/passkeys/options")
      .set((await signIn(h)).auth)
      .expect(200);
    stranger.create(so.body.options); // made, never saved
    expect((await passkeySignIn(stranger)).status).toBe(401);
    await h
      .http()
      .post("/v1/auth/passkey")
      .send({ challengeId: o.body.challengeId, response: { id: "x" } })
      .expect(422);
  });

  it("needs a recent sign-in to add one, and a passkey check to remove one", async () => {
    const user = await signIn(h);
    await ageSession(user);
    const late = await h.http().post("/v1/me/passkeys/options").set(user.auth).expect(403);
    expect(late.body.code).toBe("reauth_required");

    const fresh = await signIn(h, user.email);
    const { device, passkey } = await addPasskey(fresh);
    await ageSession(fresh);
    // With a passkey, the check is a passkey (step-up), for adding and removing alike.
    const remove = await h
      .http()
      .delete(`/v1/me/passkeys/${passkey.id}`)
      .set(fresh.auth)
      .expect(403);
    expect(remove.body.code).toBe("step_up_required");
    await h.http().post("/v1/me/passkeys/options").set(fresh.auth).expect(403);

    const o = await h.http().post("/v1/me/step-up/options").set(fresh.auth).expect(200);
    expect(o.body.options.allowCredentials).toHaveLength(1);
    await h
      .http()
      .post("/v1/me/step-up")
      .set(fresh.auth)
      .send({ challengeId: o.body.challengeId, response: device.get(o.body.options) })
      .expect(200);
    await h
      .http()
      .patch(`/v1/me/passkeys/${passkey.id}`)
      .set(fresh.auth)
      .send({ name: "Лаптоп" })
      .expect(204);
    await h.http().delete(`/v1/me/passkeys/${passkey.id}`).set(fresh.auth).expect(204);
    const sec = await h.http().get("/v1/me/security").set(fresh.auth).expect(200);
    expect(sec.body.passkeys).toEqual([]);
    expect(sec.body.events[0]).toMatchObject({
      action: "passkey_removed",
      details: { name: "Лаптоп" },
    });
  });
});

describe("two-step sign-in", () => {
  it("asks for the passkey after the email link and only then starts a session", async () => {
    const user = await signIn(h);
    const { device } = await addPasskey(user);
    await h.http().put("/v1/me/security").set(user.auth).send({ requirePasskey: true }).expect(204);

    await h.http().post("/v1/auth/email/start").send({ email: user.email }).expect(202);
    const first = await h
      .http()
      .post("/v1/auth/email/verify")
      .send({ token: h.mailer.lastTokenFor(user.email), client: "web" })
      .expect(200);
    expect(first.body).toMatchObject({ mfaRequired: true });
    expect(first.body.accessToken).toBeUndefined();
    expect(first.headers["set-cookie"]).toBeUndefined();
    expect(first.body.options.allowCredentials).toHaveLength(1);

    // Another person's passkey does not complete it.
    const other = await signIn(h);
    const { device: otherDevice } = await addPasskey(other);
    await h
      .http()
      .post("/v1/auth/passkey/second-step")
      .send({
        mfaToken: first.body.mfaToken,
        response: otherDevice.get(first.body.options),
        client: "native",
      })
      .expect(401);
    // The pending step is used up by the failed try: start again.
    await h.http().post("/v1/auth/email/start").send({ email: user.email }).expect(202);
    const again = await h
      .http()
      .post("/v1/auth/email/verify")
      .send({ token: h.mailer.lastTokenFor(user.email), client: "native" })
      .expect(200);
    const done = await h
      .http()
      .post("/v1/auth/passkey/second-step")
      .send({
        mfaToken: again.body.mfaToken,
        response: device.get(again.body.options),
        client: "native",
      })
      .expect(200);
    const sec = await h.http().get("/v1/me/security").set(authOf(done.body)).expect(200);
    expect(sec.body).toMatchObject({
      requirePasskey: true,
      session: { amr: ["email", "passkey"] },
    });
    expect(sec.body.events[0]).toMatchObject({
      action: "sign_in",
      details: { method: "email+passkey" },
    });

    // The last passkey stays while two-step is on.
    const pk = sec.body.passkeys[0].id;
    await h.http().delete(`/v1/me/passkeys/${pk}`).set(authOf(done.body)).expect(409);
  });

  it("cannot be turned on without a passkey", async () => {
    const user = await signIn(h);
    await h.http().put("/v1/me/security").set(user.auth).send({ requirePasskey: true }).expect(403);
  });
});

describe("admin step-up, alerts and headers", () => {
  it("opens platform statistics only after a passkey check", async () => {
    const admin = await signIn(h, adminEmail);
    const blocked = await h.http().get("/v1/admin/overview").set(admin.auth).expect(403);
    expect(blocked.body.code).toBe("step_up_required");
    await addPasskey(admin); // creating it is a check with biometrics or PIN
    await h.http().get("/v1/admin/overview").set(admin.auth).expect(200);
  });

  it("emails the person when their account is signed in again", async () => {
    const email = uniqueEmail("alert");
    await signIn(h, email); // new account: no alert
    expect(
      h.mailer.sent.filter((m) => m.to === email && /Нова најава|New sign-in/.test(m.subject)),
    ).toHaveLength(0);
    await signIn(h, email);
    const alert = h.mailer.sent.filter((m) => m.to === email).at(-1);
    expect(alert?.subject).toMatch(/Нова најава|New sign-in/);
    expect(alert?.text).toContain("https://app.activen.test/profile");
  });

  it("sends strict security headers", async () => {
    const res = await h.http().get("/health/live").expect(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
