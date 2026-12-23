import { SoftAuthenticator } from "./soft-authenticator.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addActivity,
  link,
  signIn,
  signInCoach,
  startHarness,
  uniqueEmail,
  type Harness,
} from "./harness.js";

/** The operators' dashboard: only for ADMIN_EMAILS, aggregates only. */
const adminEmail = uniqueEmail("operator");
let h: Harness;
beforeAll(async () => {
  h = await startHarness(
    {},
    { ADMIN_EMAILS: `someone-else@example.com, ${adminEmail.toUpperCase()}` },
  );
});
afterAll(() => h.close());

describe("admin dashboard", () => {
  it("makes a listed email admin at sign-in and shows platform statistics", async () => {
    const admin = await signIn(h, adminEmail);
    const me = await h.http().get("/v1/me").set(admin.auth).expect(200);
    expect(me.body.user.roles).toContain("admin");

    const coach = await signInCoach(h);
    const athlete = await signIn(h);
    await link(h, coach, athlete, ["activities"]);
    await addActivity(h, athlete.id, new Date().toISOString().slice(0, 10));

    // Platform data needs a passkey check (step-up); making the first passkey is one.
    await h.http().get("/v1/admin/overview").set(admin.auth).expect(403);
    const opts = await h.http().post("/v1/me/passkeys/options").set(admin.auth).expect(200);
    const device = new SoftAuthenticator("https://app.activen.test");
    await h
      .http()
      .post("/v1/me/passkeys")
      .set(admin.auth)
      .send({ challengeId: opts.body.challengeId, response: device.create(opts.body.options) })
      .expect(201);
    const res = await h.http().get("/v1/admin/overview").set(admin.auth).expect(200);
    const o = res.body;
    expect(o.totals.users).toBeGreaterThanOrEqual(3);
    expect(o.totals.coaches).toBeGreaterThanOrEqual(1);
    expect(o.totals.admins).toBeGreaterThanOrEqual(1);
    expect(o.totals.active1).toBeGreaterThanOrEqual(3); // signed in today
    expect(o.weeks).toHaveLength(12);
    expect(o.weeks.at(-1).activities).toBeGreaterThanOrEqual(1);
    expect(o.coaching.activeLinks).toBeGreaterThanOrEqual(1);
    expect(
      o.providers.find((p: { provider: string }) => p.provider === "email").users,
    ).toBeGreaterThanOrEqual(3);
    // No people in it: no emails anywhere in the answer.
    expect(JSON.stringify(o)).not.toContain("@");

    // Revenue: a paying Plan athlete and one paying the coach.
    const day = 86_400_000;
    const sub = {
      interval: "month" as const,
      status: "active" as const,
      startedAt: new Date(Date.now() - 40 * day).toISOString(),
      currentPeriodEnd: new Date(Date.now() + 20 * day).toISOString(),
    };
    await h.repos.billing.upsert({ ...sub, userId: athlete.id, tier: "plan", priceCents: 499 });
    await h.repos.billing.upsert({
      ...sub,
      userId: athlete.id,
      tier: "coach",
      coachId: coach.id,
      priceCents: 4000,
    });
    const rev = (await h.http().get("/v1/admin/revenue").set(admin.auth).expect(200)).body;
    expect(rev.totals.mrrCents).toBeGreaterThanOrEqual(4499);
    expect(rev.totals.netMrrCents).toBeGreaterThanOrEqual(499 + 600);
    expect(rev.months).toHaveLength(12);
    expect(rev.coaches[0]).toMatchObject({ athletes: 1, gmvCents: 4000, feeCents: 600 });
    expect(JSON.stringify(rev)).not.toContain("@");

    const ai = (await h.http().get("/v1/admin/ai").set(admin.auth).expect(200)).body;
    expect(ai).toMatchObject({
      configured: false,
      model: "claude-haiku-5-5",
      monthlyBudgetUsd: 20,
    });
    expect(ai.days).toHaveLength(30);
  });

  it("is forbidden for everyone else, and the role cannot be taken through the API", async () => {
    const athlete = await signIn(h);
    const coach = await signInCoach(h);
    await h.http().get("/v1/admin/overview").set(athlete.auth).expect(403);
    await h.http().get("/v1/admin/overview").set(coach.auth).expect(403);
    await h.http().get("/v1/admin/revenue").set(athlete.auth).expect(403);
    await h.http().get("/v1/admin/ai").set(coach.auth).expect(403);
    await h.http().get("/v1/admin/overview").expect(401);
    await h.http().put("/v1/me/roles/admin").set(athlete.auth).expect(422);
  });

  it("follows ADMIN_EMAILS at startup: removed from the list, no longer admin", async () => {
    const other = await startHarness({}, { ADMIN_EMAILS: "" });
    try {
      const again = await signIn(other, adminEmail);
      const me = await other.http().get("/v1/me").set(again.auth).expect(200);
      expect(me.body.user.roles).not.toContain("admin");
      await other.http().get("/v1/admin/overview").set(again.auth).expect(403);
    } finally {
      await other.close();
    }
  });
});

describe("the platform app is its own instance", () => {
  const APP = "https://app.activen.test";
  const ADMIN = "https://admin.activen.test";

  it("answers platform data only to the platform app's origin, after a passkey sign-in there", async () => {
    const email = uniqueEmail("operator");
    const own = await startHarness(
      {},
      { ADMIN_EMAILS: email, ADMIN_WEB_URL: ADMIN, WEBAUTHN_RP_ID: "activen.test" },
    );
    try {
      // The passkey is made in the ActiveN app (same site: activen.test).
      const admin = await signIn(own, email);
      const opts = await own.http().post("/v1/me/passkeys/options").set(admin.auth).expect(200);
      const device = new SoftAuthenticator(APP, "activen.test");
      await own
        .http()
        .post("/v1/me/passkeys")
        .set(admin.auth)
        .send({ challengeId: opts.body.challengeId, response: device.create(opts.body.options) })
        .expect(201);

      // From the athlete and coach app, or with no origin at all, the routes do not exist.
      await own.http().get("/v1/admin/overview").set(admin.auth).expect(404);
      await own.http().get("/v1/admin/overview").set(admin.auth).set("Origin", APP).expect(404);

      // Signing in with the passkey on the platform app is the fresh check the data needs.
      const o = await own.http().post("/v1/auth/passkey/options").set("Origin", ADMIN).expect(200);
      const signedIn = await own
        .http()
        .post("/v1/auth/passkey")
        .set("Origin", ADMIN)
        .send({
          challengeId: o.body.challengeId,
          response: device.get(o.body.options, { origin: ADMIN }),
          client: "native",
        })
        .expect(200);
      const res = await own
        .http()
        .get("/v1/admin/overview")
        .set("Authorization", `Bearer ${signedIn.body.accessToken}`)
        .set("Origin", ADMIN)
        .expect(200);
      expect(res.body.totals.admins).toBeGreaterThanOrEqual(1);
      expect(res.headers["access-control-allow-origin"]).toBe(ADMIN);
    } finally {
      await own.close();
    }
  });

  it("requires the platform app's address in production when there are operators", async () => {
    const { loadConfig, ConfigError } = await import("../src/config.js");
    const base = {
      DATABASE_URL: "postgres://x@localhost/x",
      NODE_ENV: "production",
      AUTH_SIGNING_KEY: "{}",
      ADMIN_EMAILS: "ops@example.com",
    };
    expect(() => loadConfig(base)).toThrow(ConfigError);
    const c = loadConfig({ ...base, ADMIN_WEB_URL: "https://admin.activen.app" });
    expect(c.CORS_ORIGINS).toContain("https://admin.activen.app");
    expect(c.WEBAUTHN_ORIGINS).toContain("https://admin.activen.app");
  });
});
