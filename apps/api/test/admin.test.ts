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
  });

  it("is forbidden for everyone else, and the role cannot be taken through the API", async () => {
    const athlete = await signIn(h);
    const coach = await signInCoach(h);
    await h.http().get("/v1/admin/overview").set(athlete.auth).expect(403);
    await h.http().get("/v1/admin/overview").set(coach.auth).expect(403);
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
