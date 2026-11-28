/**
 * The platform dashboard for ActiveN's operators (role `admin`): growth, activity, regions,
 * coaches, sources and health. Aggregates only, never a list of people: the one exception is
 * the coaches with the most athletes (display name and count), who run businesses on the
 * platform. A region with fewer than {@link MIN_CELL} users is folded into "other".
 */
import { activityGroup, regionOfTimeZone, type Continent } from "@activen/domain";

/** Smallest group shown on its own (k-anonymity for regions and cohorts). */
export const MIN_CELL = 3;

export type CoachBucket = "0" | "1" | "2-5" | "6-10" | "11+";
export const COACH_BUCKETS: readonly CoachBucket[] = ["0", "1", "2-5", "6-10", "11+"];

export function coachBucket(athletes: number): CoachBucket {
  if (athletes <= 0) return "0";
  if (athletes === 1) return "1";
  if (athletes <= 5) return "2-5";
  if (athletes <= 10) return "6-10";
  return "11+";
}

export interface AdminRegion {
  /** ISO country code; null is "other" (unknown zones and small groups). */
  country: string | null;
  continent: Continent;
  users: number;
  athletes: number;
  coaches: number;
  /** Signed up in the last 30 days. */
  newUsers30: number;
}

export interface AdminCohort {
  /** First day of the signup month. */
  month: string;
  size: number;
  /** Percent of the cohort active in month +1, +2, +3 (null: that month has not come yet). */
  retained: (number | null)[];
}

export interface AdminOverviewDto {
  generatedAt: string;
  totals: {
    users: number;
    athletes: number;
    coaches: number;
    admins: number;
    newUsers7: number;
    newUsers30: number;
    /** Did something in the app (signed in, synced, logged, planned, wrote) in the period. */
    active1: number;
    active7: number;
    active30: number;
  };
  /** Last 12 weeks, oldest first. */
  weeks: {
    weekStart: string;
    newAthletes: number;
    newCoaches: number;
    /** All users at the end of the week. */
    users: number;
    activeUsers: number;
    activities: number;
    distanceInMeters: number;
  }[];
  /** Last 6 signup months, oldest first. */
  cohorts: AdminCohort[];
  regions: AdminRegion[];
  continents: { continent: Continent; users: number }[];
  locales: { locale: string; users: number }[];
  units: { unit: "metric" | "imperial"; users: number }[];
  /** Sign-in methods (a user can have several). */
  providers: { provider: "google" | "apple" | "email"; users: number }[];
  /** Connected vendors and where activities come from (last 30 days). */
  sources: { vendor: string; connections: number; errors: number; activities30: number }[];
  activities: {
    total: number;
    last30: number;
    distance30InMeters: number;
    duration30InSeconds: number;
    /** Activities of the last 30 days rated with RPE (athlete or watch), in percent. */
    rated30: number | null;
    byGroup30: { group: string; count: number; durationInSeconds: number }[];
  };
  coaching: {
    coaches: number;
    /** Coaches with at least one active athlete. */
    activeCoaches: number;
    activeLinks: number;
    pendingInvites: number;
    athletesWithCoach: number;
    averageAthletesPerCoach: number | null;
    distribution: { bucket: CoachBucket; coaches: number }[];
    top: { name: string; athletes: number }[];
    plannedSessions30: number;
    comments30: number;
  };
  engagement: {
    goals: number;
    wellnessDays30: number;
    briefingReminders: number;
    manualZones: number;
  };
  sync: {
    /** Vendor events of the last 7 days by status. */
    events7: { status: string; count: number }[];
    connectionErrors: number;
  };
}

/** Percent with one decimal, or null without a base. */
export const percentOf = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;

/** Folds regions below {@link MIN_CELL} users into one "other" row (country null). */
export function foldSmallRegions(rows: AdminRegion[]): AdminRegion[] {
  const kept: AdminRegion[] = [];
  const other: AdminRegion = {
    country: null,
    continent: "other",
    users: 0,
    athletes: 0,
    coaches: 0,
    newUsers30: 0,
  };
  for (const r of rows) {
    if (r.country !== null && r.users >= MIN_CELL) kept.push(r);
    else {
      other.users += r.users;
      other.athletes += r.athletes;
      other.coaches += r.coaches;
      other.newUsers30 += r.newUsers30;
    }
  }
  kept.sort((a, b) => b.users - a.users || (a.country ?? "").localeCompare(b.country ?? ""));
  return other.users > 0 ? [...kept, other] : kept;
}

/** What the database counts; {@link adminOverview} turns it into the dashboard. */
export interface AdminRawStats {
  /** ISO time the numbers were read. */
  now: string;
  totals: AdminOverviewDto["totals"];
  weeks: AdminOverviewDto["weeks"];
  /** Signup months with the cohort members active in month +1, +2, +3. */
  cohorts: { month: string; size: number; active: [number, number, number] }[];
  zones: {
    timeZone: string;
    users: number;
    athletes: number;
    coaches: number;
    newUsers30: number;
  }[];
  locales: { locale: string | null; users: number }[];
  units: { unit: "metric" | "imperial"; users: number }[];
  providers: AdminOverviewDto["providers"];
  connections: { vendor: string; connections: number; errors: number }[];
  activitiesByVendor30: { vendor: string; count: number }[];
  activityTypes30: { activityType: string; count: number; durationInSeconds: number }[];
  activities: {
    total: number;
    last30: number;
    distance30InMeters: number;
    duration30InSeconds: number;
    rated30: number;
  };
  /** How many coaches have N active athletes. */
  teamSizes: { athletes: number; coaches: number }[];
  topCoaches: { name: string; athletes: number }[];
  coaching: {
    activeLinks: number;
    pendingInvites: number;
    athletesWithCoach: number;
    plannedSessions30: number;
    comments30: number;
  };
  engagement: AdminOverviewDto["engagement"];
  syncEvents7: { status: string; count: number }[];
}

const monthsBetween = (from: string, to: string) => {
  const a = new Date(from);
  const b = new Date(to);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
};

/** The dashboard from the raw counts: regions, cohorts in percent, sports, buckets. */
export function adminOverview(raw: AdminRawStats): AdminOverviewDto {
  const byCountry = new Map<string, AdminRegion>();
  for (const z of raw.zones) {
    const { country, continent } = regionOfTimeZone(z.timeZone);
    const key = country ?? `?${continent}`;
    const r = byCountry.get(key) ?? {
      country,
      continent,
      users: 0,
      athletes: 0,
      coaches: 0,
      newUsers30: 0,
    };
    r.users += z.users;
    r.athletes += z.athletes;
    r.coaches += z.coaches;
    r.newUsers30 += z.newUsers30;
    byCountry.set(key, r);
  }
  const continents = new Map<Continent, number>();
  for (const r of byCountry.values())
    continents.set(r.continent, (continents.get(r.continent) ?? 0) + r.users);

  const groups = new Map<string, { group: string; count: number; durationInSeconds: number }>();
  for (const t of raw.activityTypes30) {
    const group = activityGroup(t.activityType);
    const g = groups.get(group) ?? { group, count: 0, durationInSeconds: 0 };
    g.count += t.count;
    g.durationInSeconds += t.durationInSeconds;
    groups.set(group, g);
  }

  const vendors = new Set([
    ...raw.connections.map((c) => c.vendor),
    ...raw.activitiesByVendor30.map((a) => a.vendor),
  ]);
  const sources = [...vendors]
    .map((vendor) => {
      const c = raw.connections.find((x) => x.vendor === vendor);
      return {
        vendor,
        connections: c?.connections ?? 0,
        errors: c?.errors ?? 0,
        activities30: raw.activitiesByVendor30.find((x) => x.vendor === vendor)?.count ?? 0,
      };
    })
    .sort((a, b) => b.activities30 - a.activities30 || b.connections - a.connections);

  const distribution = COACH_BUCKETS.map((bucket) => ({
    bucket,
    coaches: raw.teamSizes
      .filter((t) => coachBucket(t.athletes) === bucket)
      .reduce((s, t) => s + t.coaches, 0),
  }));
  const coaches = raw.teamSizes.reduce((s, t) => s + t.coaches, 0);
  const activeCoaches = raw.teamSizes
    .filter((t) => t.athletes > 0)
    .reduce((s, t) => s + t.coaches, 0);
  const linked = raw.teamSizes.reduce((s, t) => s + t.athletes * t.coaches, 0);

  const thisMonth = raw.now.slice(0, 7) + "-01";
  return {
    generatedAt: raw.now,
    totals: raw.totals,
    weeks: raw.weeks,
    cohorts: raw.cohorts.map((c) => ({
      month: c.month,
      size: c.size,
      retained: c.active.map((n, i) =>
        monthsBetween(c.month, thisMonth) < i + 1 || c.size < MIN_CELL
          ? null
          : Math.round((n / c.size) * 100),
      ),
    })),
    regions: foldSmallRegions([...byCountry.values()]),
    continents: [...continents.entries()]
      .map(([continent, users]) => ({ continent, users }))
      .sort((a, b) => b.users - a.users),
    locales: raw.locales
      .map((l) => ({ locale: l.locale ?? "auto", users: l.users }))
      .sort((a, b) => b.users - a.users),
    units: raw.units,
    providers: [...raw.providers].sort((a, b) => b.users - a.users),
    sources,
    activities: {
      total: raw.activities.total,
      last30: raw.activities.last30,
      distance30InMeters: raw.activities.distance30InMeters,
      duration30InSeconds: raw.activities.duration30InSeconds,
      rated30: percentOf(raw.activities.rated30, raw.activities.last30),
      byGroup30: [...groups.values()].sort((a, b) => b.durationInSeconds - a.durationInSeconds),
    },
    coaching: {
      coaches,
      activeCoaches,
      ...raw.coaching,
      averageAthletesPerCoach: activeCoaches
        ? Math.round((linked / activeCoaches) * 10) / 10
        : null,
      distribution,
      top: raw.topCoaches,
    },
    engagement: raw.engagement,
    sync: {
      events7: raw.syncEvents7,
      connectionErrors: raw.connections.reduce((s, c) => s + c.errors, 0),
    },
  };
}
