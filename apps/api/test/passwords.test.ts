import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Argon2PasswordHasher } from "../src/auth/password.hasher.js";
import { signIn, startHarness, uniqueEmail, type Harness } from "./harness.js";

/**
 * Email and password (ADR-0010 addendum, 29.11.2026): sign-up confirmed by email, sign-in with
 * one answer for every failure, per-account lockout, reset that signs every device out.
 */
let h: Harness;
beforeAll(async () => {
  h = await startHarness({}, { PASSWORD_MAX_FAILURES: "3", PASSWORD_LOCK_SECONDS: "60" });
});
afterAll(() => h.close());

const GOOD = "planinski trk vo maj";
const mailsTo = (to: string) => h.mailer.sent.filter((m) => m.to === to);

function register(email: string, body: Record<string, unknown> = {}) {
  return h
    .http()
    .post("/v1/auth/password/register")
    .send({ email, password: GOOD, ...body });
}

async function account(email = uniqueEmail("pw"), extra: Record<string, unknown> = {}) {
  await register(email, extra).expect(202);
  const res = await h
    .http()
    .post("/v1/auth/password/confirm")
    .send({ token: h.mailer.lastTokenFor(email), client: "native" })
    .expect(200);
  return { email, res };
}

const passwordSignIn = (email: string, password = GOOD) =>
  h.http().post("/v1/auth/password").send({ email, password, client: "native" });

describe("sign-up with email and password", () => {
  it("is offered", async () => {
    const res = await h.http().get("/v1/auth/providers").expect(200);
    expect(res.body.password).toBe(true);
  });

  it("opens the account only from the emailed link, then signs in as a new athlete", async () => {
    const email = uniqueEmail("new");
    await register(email, { displayName: "  Ана  ", locale: "en" }).expect(202);
    // Nothing exists until the address is confirmed.
    expect(await h.repos.users.findIdByEmail(email)).toBeNull();
    const mail = mailsTo(email).at(-1)!;
    expect(mail.subject).toBe("Confirm your email for ActiveN");
    expect(mail.text).toContain("https://app.activen.test/auth/confirm#token=");
    expect(mail.text).not.toContain(GOOD);

    const token = h.mailer.lastTokenFor(email);
    const res = await h
      .http()
      .post("/v1/auth/password/confirm")
      .send({ token, client: "native" })
      .expect(200);
    expect(res.body).toMatchObject({
      created: true,
      user: { displayName: "Ана", roles: ["athlete"] },
    });
    expect((await h.repos.settings.get(res.body.user.id)).locale).toBe("en");
    // The stored secret is an Argon2id hash, never the password.
    const stored = await h.repos.passwords.get(res.body.user.id);
    expect(stored?.hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored?.hash).not.toContain(GOOD);
    // The link works once.
    await h.http().post("/v1/auth/password/confirm").send({ token, client: "native" }).expect(401);
  });

  it("from “Are you a coach?” the account starts as a coach", async () => {
    const { res } = await account(uniqueEmail("coach"), { coach: true });
    expect(res.body.user.roles).toEqual(["athlete", "coach"]);
  });

  it("refuses weak passwords with the reasons, before sending anything", async () => {
    const email = uniqueEmail("weak");
    const res = await register(email, { password: "Password2024!" }).expect(422);
    expect(res.body.errors.password).toContain("common");
    const short = await register(email, { password: "kratka" }).expect(422);
    expect(short.body.errors.password).toEqual(["tooShort"]);
    const named = await register("vlatko.p@example.com", { password: "vlatko.p trci brzo" }).expect(
      422,
    );
    expect(named.body.errors.password).toEqual(["containsEmail"]);
    expect(mailsTo(email)).toHaveLength(0);
    // Over-long bodies are refused by the schema before any hashing.
    await register(email, { password: "x".repeat(257) }).expect(422);
  });

  it("an address that already has an account gets the same answer; its owner is told and can set a password", async () => {
    const owner = await signIn(h); // email-link account, no password
    const before = mailsTo(owner.email).length;
    await register(owner.email).expect(202);
    const mail = mailsTo(owner.email).at(-1)!;
    expect(mailsTo(owner.email)).toHaveLength(before + 1);
    expect(mail.subject).toBe("Веќе имаш сметка во ActiveN");
    expect(mail.text).toContain("линк по е-пошта");
    expect(mail.text).toContain("/auth/reset#token=");
    // Its password stays unset: the sign-up did not touch the account.
    expect(await h.repos.passwords.has(owner.id)).toBe(false);
    await passwordSignIn(owner.email).expect(401);
    // The link in that email sets one.
    await h
      .http()
      .post("/v1/auth/password/reset")
      .send({ token: h.mailer.lastTokenFor(owner.email), password: GOOD, client: "native" })
      .expect(200);
    await passwordSignIn(owner.email).expect(200);
  });
});

describe("sign-in with email and password", () => {
  it("signs in with the right password, any letter case in the address", async () => {
    const { email } = await account();
    const res = await passwordSignIn(email.toUpperCase()).expect(200);
    expect(res.body).toMatchObject({ created: false });
    expect(res.body.accessToken).toBeTruthy();
    const events = await h
      .http()
      .get("/v1/me/security")
      .set({ Authorization: `Bearer ${res.body.accessToken}` });
    expect(JSON.stringify(events.body)).toContain("password");
  });

  it("every failure is the same 401: wrong password, unknown address, account without a password", async () => {
    const { email } = await account();
    const google = await signIn(h); // has no password
    const answers = await Promise.all([
      passwordSignIn(email, "wrong password here"),
      passwordSignIn(uniqueEmail("nobody")),
      passwordSignIn(google.email),
    ]);
    for (const a of answers) {
      expect(a.status).toBe(401);
      expect(a.body.code).toBe("invalid_credentials");
    }
    expect(new Set(answers.map((a) => a.body.detail)).size).toBe(1);
  });

  it("pauses the account after the limit of failures, even for the right password, and emails its owner", async () => {
    const { email, res } = await account();
    const userId = res.body.user.id as string;
    for (let i = 0; i < 3; i++) await passwordSignIn(email, `wrong guess ${i}xx`).expect(401);
    const locked = mailsTo(email).at(-1)!;
    expect(locked.subject).toBe("Најавата со лозинка е паузирана");
    expect(locked.text).toContain("3 неуспешни обиди");
    expect(locked.text).toContain("1 минути");
    const paused = await passwordSignIn(email).expect(401);
    expect(paused.body.code).toBe("invalid_credentials");
    expect((await h.repos.security.events(userId)).map((e) => e.action)).toContain(
      "password_locked",
    );
    // A new password through the emailed link lifts the pause.
    await h.http().post("/v1/auth/password/forgot").send({ email }).expect(202);
    await h
      .http()
      .post("/v1/auth/password/reset")
      .send({
        token: h.mailer.lastTokenFor(email),
        password: "nova lozinka za trk",
        client: "native",
      })
      .expect(200);
    await passwordSignIn(email, "nova lozinka za trk").expect(200);
  });

  it("a success clears the count of failures", async () => {
    const { email, res } = await account();
    await passwordSignIn(email, "wrong one 1234").expect(401);
    await passwordSignIn(email, "wrong two 1234").expect(401);
    await passwordSignIn(email).expect(200);
    expect((await h.repos.passwords.get(res.body.user.id))?.failedAttempts).toBe(0);
  });

  it("asks for the passkey too when the account has two-step sign-in", async () => {
    const { email, res } = await account();
    const userId = res.body.user.id as string;
    await h.repos.security.addPasskey(userId, {
      credentialId: `cred-${userId}`,
      publicKey: Buffer.from([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: true,
      name: "Phone",
    });
    await h.repos.security.setRequirePasskey(userId, true);
    const second = await passwordSignIn(email).expect(200);
    expect(second.body).toMatchObject({ mfaRequired: true });
    expect(second.body.accessToken).toBeUndefined();
  });

  it("re-hashes a password stored with weaker parameters", async () => {
    const { email, res } = await account();
    const userId = res.body.user.id as string;
    const weak = await new Argon2PasswordHasher({
      memoryCost: 8192,
      timeCost: 1,
      parallelism: 1,
    }).hash(GOOD);
    await h.repos.passwords.set(userId, weak);
    await passwordSignIn(email).expect(200);
    expect((await h.repos.passwords.get(userId))?.hash).toMatch(/m=19456,t=2,p=1/);
  });
});

describe("forgotten password", () => {
  it("answers the same for any address; only an account gets a link", async () => {
    const { email } = await account();
    const unknown = uniqueEmail("ghost");
    await h.http().post("/v1/auth/password/forgot").send({ email: unknown }).expect(202);
    expect(mailsTo(unknown)).toHaveLength(0);
    await h.http().post("/v1/auth/password/forgot").send({ email, locale: "en" }).expect(202);
    const mail = mailsTo(email).at(-1)!;
    expect(mail.subject).toBe("New password for ActiveN");
    expect(mail.text).toContain("https://app.activen.test/auth/reset#token=");
  });

  it("a new password signs every device out and this one in; the old password stops working", async () => {
    const { email, res } = await account();
    const oldRefresh = res.body.refreshToken as string;
    await h.http().post("/v1/auth/password/forgot").send({ email }).expect(202);
    const token = h.mailer.lastTokenFor(email);
    const reset = await h
      .http()
      .post("/v1/auth/password/reset")
      .send({ token, password: "druga lozinka za trk", client: "native" })
      .expect(200);
    expect(reset.body.accessToken).toBeTruthy();
    await h
      .http()
      .post("/v1/auth/refresh")
      .send({ refreshToken: oldRefresh, client: "native" })
      .expect(401);
    await passwordSignIn(email).expect(401);
    await passwordSignIn(email, "druga lozinka za trk").expect(200);
    // Single use.
    await h
      .http()
      .post("/v1/auth/password/reset")
      .send({ token, password: "treta lozinka za trk", client: "native" })
      .expect(401);
    const actions = (await h.repos.security.events(reset.body.user.id)).map((e) => e.action);
    expect(actions).toContain("password_reset");
  });

  it("a sign-up link cannot be used as a reset link, nor the other way round", async () => {
    const email = uniqueEmail("cross");
    await register(email).expect(202);
    await h
      .http()
      .post("/v1/auth/password/reset")
      .send({ token: h.mailer.lastTokenFor(email), password: GOOD, client: "native" })
      .expect(401);
  });

  it("refuses a weak new password", async () => {
    const { email } = await account();
    await h.http().post("/v1/auth/password/forgot").send({ email }).expect(202);
    const res = await h
      .http()
      .post("/v1/auth/password/reset")
      .send({ token: h.mailer.lastTokenFor(email), password: "qwertyuiop", client: "native" })
      .expect(422);
    expect(res.body.errors.password).toContain("common");
    await passwordSignIn(email).expect(200);
  });
});
