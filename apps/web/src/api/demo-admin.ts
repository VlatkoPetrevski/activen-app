import {
  adminAi,
  adminOverview,
  adminRevenue,
  type AdminAiDto,
  type AdminOverviewDto,
  type AdminRawStats,
  type AdminRevenueDto,
  type RevenueRawStats,
} from "@activen/contracts";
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

/**
 * Sample subscriptions for the demo's Revenue tab: Plan and Coach athletes who joined over the
 * last year, some after a trial, a few who left. Computed by the same `adminRevenue` as the server.
 */
export function demoAdminRevenue(now: Date): AdminRevenueDto {
  const DAY = 86_400_000;
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY).toISOString();
  const zones = [
    "Europe/Skopje",
    "Europe/Skopje",
    "Europe/Skopje",
    "Europe/Belgrade",
    "Europe/Sofia",
    "Europe/Athens",
    "Europe/Zagreb",
    "Europe/Berlin",
  ];
  const coaches = [
    { id: "c1", name: "Марко Стојанов", price: 4000 },
    { id: "c2", name: "Ана Петровска", price: 3500 },
    { id: "c3", name: "Никола Јованов", price: 5000 },
    { id: "c4", name: "Елена Димитрова", price: 3000 },
    { id: "c5", name: "Стефан Илиевски", price: 2500 },
    { id: "c6", name: "Јована Ристова", price: 4500 },
  ];
  const subscriptions: RevenueRawStats["subscriptions"] = [];
  for (let i = 0; i < 190; i++) {
    // More joiners lately: day of joining weighted towards now.
    const startedDaysAgo = Math.round(360 * Math.pow(((i * 37) % 190) / 190, 1.6)) + 1;
    const coach = i % 5 === 0 || i % 5 === 3 ? (coaches[i % coaches.length] ?? null) : null;
    const yearly = !coach && i % 7 === 0;
    const trial = !coach && i % 3 !== 0;
    // Some leave after months of paying; some already during the trial.
    const leftInTrial = trial && i % 5 === 2 && startedDaysAgo > 20;
    const left = leftInTrial || i % 11 === 4 || i % 13 === 6;
    const leftDaysAgo = leftInTrial
      ? startedDaysAgo - 7
      : left
        ? Math.max(0, Math.round(startedDaysAgo * 0.4) - 5)
        : null;
    const trialEnds = trial ? startedDaysAgo - 14 : null;
    const neverPaid =
      left && trialEnds !== null && leftDaysAgo !== null && leftDaysAgo >= trialEnds;
    subscriptions.push({
      id: `s${i}`,
      userId: `u${i}`,
      tier: coach ? "coach" : "plan",
      coachId: coach?.id ?? null,
      coachName: coach?.name ?? null,
      priceCents: coach ? coach.price : yearly ? 4900 : 499,
      interval: yearly ? "year" : "month",
      status: left ? "canceled" : i % 29 === 5 ? "past_due" : "active",
      startedAt: at(startedDaysAgo),
      trialEndsAt: trialEnds !== null ? at(trialEnds) : null,
      currentPeriodEnd: left
        ? at(neverPaid ? (trialEnds ?? 0) : Math.max(0, (leftDaysAgo ?? 0) - 3))
        : at(-((i % 28) + 1)),
      canceledAt: left ? at(leftDaysAgo ?? 0) : null,
      timeZone: zones[i % zones.length] ?? "Europe/Skopje",
    });
  }
  const payments: RevenueRawStats["payments"] = [];
  for (let d = 1; d < 30; d++) {
    for (let k = 0; k < 5; k++)
      payments.push({ status: "paid", amountCents: k % 2 ? 499 : 4000, occurredAt: at(d) });
    if (d % 9 === 0) payments.push({ status: "failed", amountCents: 499, occurredAt: at(d) });
    if (d === 12) payments.push({ status: "refunded", amountCents: 499, occurredAt: at(d) });
  }
  return adminRevenue({ now: now.toISOString(), subscriptions, payments });
}

/** Sample use of the AI advice for the demo's AI tab. */
export function demoAdminAi(now: Date): AdminAiDto {
  const days = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(now.getTime() - (29 - i) * 86_400_000).toISOString().slice(0, 10);
    const ready = 38 + Math.round(i * 1.4) + (i % 7 === 5 ? -12 : 0);
    const inputTokens = ready * 950;
    const outputTokens = ready * 140;
    return {
      day,
      ready,
      failed: i % 9 === 3 ? 1 : 0,
      inputTokens,
      outputTokens,
      costMicroUsd: Math.round(inputTokens * 0.1 + outputTokens * 0.5),
    };
  });
  return adminAi({
    now: now.toISOString(),
    configured: true,
    model: "claude-haiku-5-5",
    monthlyBudgetUsd: 20,
    consented: 96,
    athletes30: 88,
    days,
    feedback: { up: 412, down: 37 },
  });
}
