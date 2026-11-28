import { describe, expect, it } from "vitest";
import { adminOverview, type AdminRawStats } from "../src/index.js";

const raw = (over: Partial<AdminRawStats> = {}): AdminRawStats => ({
  now: "2026-11-28T12:00:00.000Z",
  totals: {
    users: 20,
    athletes: 18,
    coaches: 3,
    admins: 1,
    newUsers7: 2,
    newUsers30: 6,
    active1: 4,
    active7: 10,
    active30: 15,
  },
  weeks: [],
  cohorts: [
    { month: "2026-08-01", size: 10, active: [7, 5, 4] },
    { month: "2026-10-01", size: 6, active: [3, 0, 0] },
    { month: "2026-11-01", size: 2, active: [0, 0, 0] },
  ],
  zones: [
    { timeZone: "Europe/Skopje", users: 12, athletes: 11, coaches: 2, newUsers30: 4 },
    { timeZone: "Europe/Belgrade", users: 5, athletes: 4, coaches: 1, newUsers30: 1 },
    { timeZone: "Asia/Istanbul", users: 1, athletes: 1, coaches: 0, newUsers30: 0 },
    { timeZone: "", users: 2, athletes: 2, coaches: 0, newUsers30: 1 },
  ],
  locales: [
    { locale: null, users: 4 },
    { locale: "mk", users: 16 },
  ],
  units: [{ unit: "metric", users: 20 }],
  providers: [
    { provider: "email", users: 3 },
    { provider: "google", users: 17 },
  ],
  connections: [{ vendor: "garmin", connections: 8, errors: 1 }],
  activitiesByVendor30: [
    { vendor: "strava", count: 40 },
    { vendor: "garmin", count: 90 },
  ],
  activityTypes30: [
    { activityType: "RUNNING", count: 80, durationInSeconds: 80 * 3000 },
    { activityType: "TRAIL_RUNNING", count: 10, durationInSeconds: 10 * 6000 },
    { activityType: "CYCLING", count: 40, durationInSeconds: 40 * 3600 },
  ],
  activities: {
    total: 900,
    last30: 130,
    distance30InMeters: 1_300_000,
    duration30InSeconds: 444_000,
    rated30: 65,
  },
  teamSizes: [
    { athletes: 0, coaches: 1 },
    { athletes: 4, coaches: 1 },
    { athletes: 12, coaches: 1 },
  ],
  topCoaches: [{ name: "Ана", athletes: 12 }],
  coaching: {
    activeLinks: 16,
    pendingInvites: 2,
    athletesWithCoach: 16,
    plannedSessions30: 200,
    comments30: 40,
  },
  engagement: { goals: 9, wellnessDays30: 120, briefingReminders: 5, manualZones: 2 },
  syncEvents7: [{ status: "processed", count: 300 }],
  ...over,
});

describe("admin overview", () => {
  const o = adminOverview(raw());

  it("turns cohorts into percentages, only for months that have passed and big enough groups", () => {
    expect(o.cohorts).toEqual([
      { month: "2026-08-01", size: 10, retained: [70, 50, 40] },
      { month: "2026-10-01", size: 6, retained: [50, null, null] },
      { month: "2026-11-01", size: 2, retained: [null, null, null] },
    ]);
  });

  it("maps time zones to countries, folds small ones and sums continents", () => {
    expect(o.regions.map((r) => [r.country, r.users])).toEqual([
      ["MK", 12],
      ["RS", 5],
      [null, 3],
    ]);
    expect(o.continents).toEqual([
      { continent: "europe", users: 18 },
      { continent: "other", users: 2 },
    ]);
  });

  it("orders locales and providers, names an unset language", () => {
    expect(o.locales).toEqual([
      { locale: "mk", users: 16 },
      { locale: "auto", users: 4 },
    ]);
    expect(o.providers[0]).toEqual({ provider: "google", users: 17 });
  });

  it("merges connections with activity sources and groups sports", () => {
    expect(o.sources).toEqual([
      { vendor: "garmin", connections: 8, errors: 1, activities30: 90 },
      { vendor: "strava", connections: 0, errors: 0, activities30: 40 },
    ]);
    expect(o.activities.byGroup30.map((g) => [g.group, g.count])).toEqual([
      ["running", 90],
      ["cycling", 40],
    ]);
    expect(o.activities.rated30).toBe(50);
    expect(o.sync.connectionErrors).toBe(1);
  });

  it("describes coaching: buckets, active coaches and average team size", () => {
    expect(o.coaching).toMatchObject({ coaches: 3, activeCoaches: 2, averageAthletesPerCoach: 8 });
    expect(o.coaching.distribution).toEqual([
      { bucket: "0", coaches: 1 },
      { bucket: "1", coaches: 0 },
      { bucket: "2-5", coaches: 1 },
      { bucket: "6-10", coaches: 0 },
      { bucket: "11+", coaches: 1 },
    ]);
  });
});
