import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addActivity,
  link,
  planBody,
  signIn,
  signInCoach,
  startHarness,
  type Harness,
} from "./harness.js";

/** The coach's team dashboard: everyone's plan, activities only with consent, goals and races. */
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h.close());

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

describe("team dashboard", () => {
  it("adds up the team, keeps unshared activities out and lists races", async () => {
    const coach = await signInCoach(h);
    const sharing = await signIn(h);
    const private_ = await signIn(h);
    await link(h, coach, sharing, ["activities"]);
    await link(h, coach, private_, []);
    for (const offset of [-1, -3, -5]) {
      await addActivity(h, sharing.id, day(offset));
      await addActivity(h, private_.id, day(offset));
    }
    await h
      .http()
      .post("/v1/me/plan")
      .set(sharing.auth)
      .send(planBody(day(2)))
      .expect(201);
    await h
      .http()
      .put(`/v1/coach/athletes/${sharing.id}/goal`)
      .set(coach.auth)
      .send({ text: "Полумаратон за 1:45", raceDate: day(30) })
      .expect(200);

    const res = await h.http().get("/v1/coach/insights").set(coach.auth).expect(200);
    const t = res.body;
    expect(t.athletes).toBe(2);
    expect(t.sharing).toBe(1);
    expect(t.weeks).toHaveLength(12);
    const distance = t.weeks.reduce(
      (s: number, w: { distanceInMeters: number }) => s + w.distanceInMeters,
      0,
    );
    expect(distance).toBe(30_000); // only the sharing athlete's three runs
    expect(t.sportMix).toEqual([
      expect.objectContaining({ group: "running", count: 3, distanceInMeters: 30_000 }),
    ]);
    expect(t.races).toEqual([
      expect.objectContaining({ athleteId: sharing.id, daysToRace: 30, phase: "peak" }),
    ]);
    const hidden = t.rows.find((r: { athleteId: string }) => r.athleteId === private_.id);
    expect(hidden).toMatchObject({
      activitiesVisible: false,
      weekDistanceInMeters: 0,
      trend: null,
    });
  });

  it("is for coaches only and empty without athletes", async () => {
    const athlete = await signIn(h);
    await h.http().get("/v1/coach/insights").set(athlete.auth).expect(403);
    const coach = await signInCoach(h);
    const res = await h.http().get("/v1/coach/insights").set(coach.auth).expect(200);
    expect(res.body).toMatchObject({ athletes: 0, rows: [], races: [], insights: [] });
  });
});
