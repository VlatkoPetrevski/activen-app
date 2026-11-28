import { adminOverview, type AdminOverviewDto, type AdminRawStats } from "@activen/contracts";
import { addDays, weekStart, type LocalDate } from "@activen/domain";

/**
 * Sample platform statistics for the demo's operator view: a young platform growing in the
 * Balkans. Raw counts go through the same `adminOverview` as the server's, so regions, cohorts
 * and buckets are computed exactly as in production.
 */
export function demoAdminOverview(today: LocalDate, now: Date): AdminOverviewDto {
  // Deterministic "noise" so the numbers look lived-in but never change between renders.
  const wobble = (i: number, amp: number) => Math.round(Math.sin(i * 1.7 + 0.4) * amp);
  const monday = weekStart(today);
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(monday, -7 * (11 - i));
    const users = Math.round(780 + i * 42 + i * i * 2.2);
    const partial = i === 11 ? 0.55 : 1;
    return {
      weekStart: start,
      newAthletes: Math.round((32 + i * 3 + wobble(i, 6)) * partial),
      newCoaches: Math.round((3 + (i % 3) + (i > 7 ? 2 : 0)) * partial),
      users,
      activeUsers: Math.round(users * (0.58 + wobble(i, 4) / 100) * partial),
      activities: Math.round((2150 + i * 120 + wobble(i, 160)) * partial),
      distanceInMeters: Math.round((21_400 + i * 1_150 + wobble(i, 1_500)) * 1000 * partial),
    };
  });
  const users = weeks.at(-1)?.users ?? 0;
  const monthStart = (back: number) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - back);
    return d.toISOString().slice(0, 10);
  };
  const zones: [string, number, number][] = [
    // time zone, users, coaches
    ["Europe/Skopje", 512, 41],
    ["Europe/Belgrade", 168, 12],
    ["Europe/Sofia", 121, 9],
    ["Europe/Athens", 74, 5],
    ["Europe/Zagreb", 58, 4],
    ["Europe/Tirane", 41, 3],
    ["Europe/Ljubljana", 36, 3],
    ["Europe/Sarajevo", 29, 2],
    ["Europe/Vienna", 31, 1],
    ["Europe/Berlin", 44, 2],
    ["Europe/London", 23, 1],
    ["Europe/Zurich", 12, 0],
    ["Europe/Podgorica", 14, 1],
    ["America/New_York", 11, 0],
    ["America/Chicago", 4, 0],
    ["Australia/Sydney", 2, 0],
    ["Asia/Dubai", 3, 0],
    ["UTC", 9, 0],
  ];
  const zoneTotal = zones.reduce((s, z) => s + z[1], 0);
  const raw: AdminRawStats = {
    now: now.toISOString(),
    totals: {
      users,
      athletes: Math.round(users * 0.93),
      coaches: zones.reduce((s, z) => s + z[2], 0),
      admins: 2,
      newUsers7: 49,
      newUsers30: 196,
      active1: Math.round(users * 0.31),
      active7: Math.round(users * 0.6),
      active30: Math.round(users * 0.78),
    },
    weeks,
    cohorts: [5, 4, 3, 2, 1, 0].map((back, i) => {
      const size = 128 + i * 21 + wobble(i, 9);
      const keep = [0.71, 0.58, 0.52];
      return {
        month: monthStart(back),
        size,
        active: keep.map((k, j) => Math.round(size * (k + wobble(i + j, 3) / 100))) as [
          number,
          number,
          number,
        ],
      };
    }),
    zones: zones.map(([timeZone, u, c]) => ({
      timeZone,
      users: Math.round((u / zoneTotal) * users),
      athletes: Math.round((u / zoneTotal) * users) - c + Math.round(c * 0.4),
      coaches: c,
      newUsers30: Math.round((u / zoneTotal) * 196),
    })),
    locales: [
      { locale: "mk", users: Math.round(users * 0.52) },
      { locale: "en", users: Math.round(users * 0.31) },
      { locale: null, users: users - Math.round(users * 0.52) - Math.round(users * 0.31) },
    ],
    units: [
      { unit: "metric", users: users - 17 },
      { unit: "imperial", users: 17 },
    ],
    providers: [
      { provider: "google", users: Math.round(users * 0.64) },
      { provider: "apple", users: Math.round(users * 0.23) },
      { provider: "email", users: Math.round(users * 0.19) },
    ],
    connections: [
      { vendor: "garmin", connections: Math.round(users * 0.46), errors: 6 },
      { vendor: "strava", connections: Math.round(users * 0.38), errors: 3 },
      { vendor: "polar", connections: Math.round(users * 0.11), errors: 1 },
      { vendor: "suunto", connections: Math.round(users * 0.07), errors: 2 },
      { vendor: "coros", connections: Math.round(users * 0.05), errors: 0 },
    ],
    activitiesByVendor30: [
      { vendor: "garmin", count: 5_960 },
      { vendor: "strava", count: 2_410 },
      { vendor: "polar", count: 980 },
      { vendor: "suunto", count: 610 },
      { vendor: "coros", count: 420 },
      { vendor: "manual", count: 500 },
    ],
    activityTypes30: [
      { activityType: "RUNNING", count: 5_020, durationInSeconds: 5_020 * 3_300 },
      { activityType: "TRAIL_RUNNING", count: 910, durationInSeconds: 910 * 5_400 },
      { activityType: "CYCLING", count: 1_640, durationInSeconds: 1_640 * 5_100 },
      { activityType: "STRENGTH_TRAINING", count: 1_380, durationInSeconds: 1_380 * 2_700 },
      { activityType: "LAP_SWIMMING", count: 520, durationInSeconds: 520 * 2_400 },
      { activityType: "HIKING", count: 610, durationInSeconds: 610 * 9_000 },
      { activityType: "YOGA", count: 390, durationInSeconds: 390 * 2_400 },
      { activityType: "WALKING", count: 410, durationInSeconds: 410 * 3_000 },
    ],
    activities: {
      total: 148_230,
      last30: 10_880,
      distance30InMeters: 104_600_000,
      duration30InSeconds: 36_900_000,
      rated30: 6_720,
    },
    teamSizes: [
      { athletes: 0, coaches: 14 },
      { athletes: 1, coaches: 11 },
      { athletes: 3, coaches: 16 },
      { athletes: 5, coaches: 13 },
      { athletes: 8, coaches: 22 },
      { athletes: 14, coaches: 6 },
      { athletes: 27, coaches: 2 },
    ],
    topCoaches: [
      { name: "Ана Стојанова", athletes: 31 },
      { name: "Marko Jovanović", athletes: 24 },
      { name: "Ivaylo Petrov", athletes: 18 },
      { name: "Елена Трајковска", athletes: 16 },
      { name: "Nikos Papadakis", athletes: 14 },
    ],
    coaching: {
      activeLinks: 512,
      pendingInvites: 37,
      athletesWithCoach: 498,
      plannedSessions30: 8_940,
      comments30: 3_215,
    },
    engagement: {
      goals: Math.round(users * 0.57),
      wellnessDays30: 14_820,
      briefingReminders: Math.round(users * 0.34),
      manualZones: Math.round(users * 0.18),
    },
    syncEvents7: [
      { status: "processed", count: 18_420 },
      { status: "skipped", count: 640 },
      { status: "failed", count: 23 },
      { status: "pending", count: 4 },
    ],
  };
  return adminOverview(raw);
}
