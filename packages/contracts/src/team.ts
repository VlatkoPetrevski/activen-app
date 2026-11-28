/**
 * The coach's team dashboard: the whole squad in one view, built from the same per-athlete
 * analytics the roster uses (so numbers never disagree), plus each athlete's goal.
 *
 * Practice behind the numbers and the suggestions:
 * - Intensity distribution: endurance athletes at every level do most of their sessions easy;
 *   ~80 % easy / 20 % hard ("polarized", Seiler 2010; Stöggl & Sperlich 2014).
 * - Acute:chronic load ratio, sweet spot 0.8–1.3 (IOC consensus 2016; Gabbett 2016).
 * - Form (fitness − fatigue): ranges of the Performance Management Chart (TrainingPeaks).
 * - Taper: volume down ~40–60 % over the last 2 weeks before a race, intensity kept
 *   (Bosquet et al., meta-analysis 2007).
 * Only athletes who share activities count in activity and plan numbers (without their activities
 * a missed session cannot be told from a done one); goals and races count for everyone.
 */
import { activityGroup, addDays, weekStart, type LocalDate } from "@activen/domain";
import type { AnalyticsFlag, AthleteAnalyticsDto, LoadRatioLevel } from "./analytics.js";
import type { GoalDto } from "./goals.js";

/** Form bands of the Performance Management Chart. */
export type FormBand = "transition" | "fresh" | "neutral" | "optimal" | "risk";

export function formBand(form: number): FormBand {
  if (form > 25) return "transition";
  if (form > 5) return "fresh";
  if (form >= -10) return "neutral";
  if (form >= -30) return "optimal";
  return "risk";
}

/** Where an athlete is on the way to a race. */
export type RacePhase = "taper" | "peak" | "build" | "base";

export function racePhase(daysToRace: number): RacePhase {
  if (daysToRace <= 14) return "taper";
  if (daysToRace <= 42) return "peak";
  if (daysToRace <= 112) return "build";
  return "base";
}

/** Time of day blocks for "when does the team train". */
export const DAY_BLOCKS = ["morning", "midday", "afternoon", "evening"] as const;
export type DayBlock = (typeof DAY_BLOCKS)[number];

const blockOf = (hour: number): DayBlock =>
  hour < 11 ? "morning" : hour < 15 ? "midday" : hour < 19 ? "afternoon" : "evening";

export interface TeamWeek {
  weekStart: LocalDate;
  distanceInMeters: number;
  durationInSeconds: number;
  load: number;
  sessionsDone: number;
  sessionsPlanned: number;
}

export interface TeamAthleteRow {
  athleteId: string;
  displayName: string;
  activitiesVisible: boolean;
  /** Planned sessions done in the last 28 days, in percent (null: nothing planned). */
  compliance: number | null;
  /** This week so far. */
  weekDistanceInMeters: number;
  weekDurationInSeconds: number;
  /** Last 4 full weeks. */
  distance28InMeters: number;
  duration28InSeconds: number;
  /** This week against the average of the 4 weeks before, in percent (null: no history). */
  trend: number | null;
  /** Distance per week, the last 8 weeks. */
  weeklyDistance: number[];
  loadRatio: { value: number; level: LoadRatioLevel } | null;
  form: number | null;
  formBand: FormBand | null;
  averageRpe: number | null;
  flags: AnalyticsFlag[];
  lastActivityDate: LocalDate | null;
  goal: { text: string; raceDate: LocalDate | null; daysToRace: number | null } | null;
}

export interface TeamRace {
  athleteId: string;
  displayName: string;
  goal: string;
  raceDate: LocalDate;
  daysToRace: number;
  phase: RacePhase;
}

/** A suggestion for the coach, rendered as a sentence by the client. */
export type TeamInsight =
  | { code: "load_high"; names: string[] }
  | { code: "spike"; names: string[] }
  | { code: "intensity_balance"; easyPercent: number }
  | { code: "intensity_ok"; easyPercent: number }
  | { code: "low_compliance"; names: string[] }
  | { code: "taper"; name: string; days: number }
  | { code: "unrated"; percent: number }
  | { code: "inactive"; names: string[] }
  | { code: "volume_jump"; percent: number }
  | { code: "fatigued"; names: string[] }
  | { code: "all_good" };

export interface TeamInsightsDto {
  today: LocalDate;
  athletes: number;
  /** Athletes who share activities with the coach. */
  sharing: number;
  kpis: {
    compliance28: { done: number; planned: number };
    /** Compliance of the last 4 weeks minus the 4 before, in percentage points. */
    complianceChange: number | null;
    week: { distanceInMeters: number; durationInSeconds: number; sessions: number };
    /** Average full week of the last 4 (for "this week vs usual"). */
    usualWeek: { distanceInMeters: number; durationInSeconds: number };
    averageRpe7: number | null;
    trainedLast7: number;
    flagged: number;
  };
  /** Team totals per week, the last 12 weeks (current week to date last). */
  weeks: TeamWeek[];
  /** Last 28 days by sport, most time first. */
  sportMix: { group: string; durationInSeconds: number; distanceInMeters: number; count: number }[];
  /** Last 28 days by perceived effort (sessions). */
  intensity: { easy: number; moderate: number; hard: number; unrated: number };
  /** Athletes by load ratio level (unknown: no data or not shared). */
  load: Record<LoadRatioLevel | "unknown", number>;
  /** Athletes by form band today. */
  form: Record<FormBand | "unknown", number>;
  /** Sessions of the last 28 days by weekday (Monday first) and time of day. */
  rhythm: number[][];
  rows: TeamAthleteRow[];
  /** Upcoming races of the next 26 weeks, soonest first. */
  races: TeamRace[];
  insights: TeamInsight[];
}

const daysBetween = (from: LocalDate, to: LocalDate) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The dashboard from each athlete's analytics (12 weeks) and goal. */
export function teamInsights(input: {
  today: LocalDate;
  athletes: { analytics: AthleteAnalyticsDto; goal: GoalDto | null }[];
}): TeamInsightsDto {
  const { today, athletes } = input;
  const shared = athletes.filter((a) => a.analytics.summary.activitiesVisible);
  const thisWeek = weekStart(today);
  const elapsed = daysBetween(thisWeek, today) + 1;

  // Weekly team totals of the athletes who share activities (without them "done" is unknown).
  const weeks: TeamWeek[] = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(thisWeek, -7 * (11 - i));
    const of = shared.map((a) => a.analytics.weeks.find((w) => w.weekStart === start));
    return {
      weekStart: start,
      distanceInMeters: of.reduce((s, w) => s + (w?.distanceInMeters ?? 0), 0),
      durationInSeconds: of.reduce((s, w) => s + (w?.durationInSeconds ?? 0), 0),
      load: of.reduce((s, w) => s + (w?.load ?? 0), 0),
      sessionsDone: of.reduce((s, w) => s + (w?.sessionsDone ?? 0), 0),
      sessionsPlanned: of.reduce((s, w) => s + (w?.sessionsPlanned ?? 0), 0),
    };
  });
  const full = weeks.slice(-5, -1);
  const usualWeek = {
    distanceInMeters: Math.round(full.reduce((s, w) => s + w.distanceInMeters, 0) / 4),
    durationInSeconds: Math.round(full.reduce((s, w) => s + w.durationInSeconds, 0) / 4),
  };
  const current = weeks.at(-1);

  const from28 = addDays(today, -27);
  const recent = shared.flatMap((a) =>
    a.analytics.activities.filter((x) => x.calendarDate >= from28 && x.calendarDate <= today),
  );
  const week7 = recent.filter((x) => x.calendarDate > addDays(today, -7));

  const compliance28 = shared.reduce(
    (s, a) => ({
      done: s.done + a.analytics.summary.completion28.done,
      planned: s.planned + a.analytics.summary.completion28.planned,
    }),
    { done: 0, planned: 0 },
  );
  const pctOf = (ws: TeamWeek[]) => {
    const planned = ws.reduce((s, w) => s + w.sessionsPlanned, 0);
    return planned ? (ws.reduce((s, w) => s + w.sessionsDone, 0) / planned) * 100 : null;
  };
  const lastFour = pctOf(weeks.slice(-5, -1));
  const fourBefore = pctOf(weeks.slice(-9, -5));
  const rpes = week7.flatMap((x) =>
    x.feedback?.perceivedEffort ? [x.feedback.perceivedEffort] : [],
  );

  const mix = new Map<string, TeamInsightsDto["sportMix"][number]>();
  for (const x of recent) {
    const group = activityGroup(x.activityType);
    const g = mix.get(group) ?? { group, durationInSeconds: 0, distanceInMeters: 0, count: 0 };
    g.durationInSeconds += x.durationInSeconds;
    g.distanceInMeters += x.distanceInMeters ?? 0;
    g.count += 1;
    mix.set(group, g);
  }
  const intensity = shared.reduce(
    (s, a) => ({
      easy: s.easy + a.analytics.effort.easy,
      moderate: s.moderate + a.analytics.effort.moderate,
      hard: s.hard + a.analytics.effort.hard,
      unrated: s.unrated + a.analytics.effort.unrated,
    }),
    { easy: 0, moderate: 0, hard: 0, unrated: 0 },
  );

  const load: TeamInsightsDto["load"] = { low: 0, optimal: 0, elevated: 0, high: 0, unknown: 0 };
  const form: TeamInsightsDto["form"] = {
    transition: 0,
    fresh: 0,
    neutral: 0,
    optimal: 0,
    risk: 0,
    unknown: 0,
  };
  for (const a of athletes) {
    const s = a.analytics.summary;
    load[s.loadRatio?.level ?? "unknown"] += 1;
    form[s.form === null ? "unknown" : formBand(s.form)] += 1;
  }

  const rhythm = Array.from({ length: 7 }, () => DAY_BLOCKS.map(() => 0));
  for (const x of recent) {
    const local = new Date((x.startTimeInSeconds + (x.startTimeOffsetInSeconds ?? 0)) * 1000);
    const weekday = (new Date(`${x.calendarDate}T00:00:00Z`).getUTCDay() + 6) % 7;
    const row = rhythm[weekday];
    const block = DAY_BLOCKS.indexOf(blockOf(local.getUTCHours()));
    if (row) row[block] = (row[block] ?? 0) + 1;
  }

  const rows: TeamAthleteRow[] = athletes.map(({ analytics: a, goal }) => {
    const s = a.summary;
    const visible = s.activitiesVisible;
    const cur = a.weeks.at(-1);
    const prev = a.weeks.slice(-5, -1);
    // This week so far against the usual week up to the same weekday.
    const avg = (prev.reduce((t, w) => t + w.distanceInMeters, 0) / 4) * (elapsed / 7);
    const daysToRace = goal?.raceDate ? daysBetween(today, goal.raceDate) : null;
    return {
      athleteId: s.athleteId,
      displayName: s.displayName,
      activitiesVisible: visible,
      compliance:
        visible && s.completion28.planned
          ? Math.round((s.completion28.done / s.completion28.planned) * 100)
          : null,
      weekDistanceInMeters: visible ? (cur?.distanceInMeters ?? 0) : 0,
      weekDurationInSeconds: visible ? (cur?.durationInSeconds ?? 0) : 0,
      distance28InMeters: visible ? prev.reduce((t, w) => t + w.distanceInMeters, 0) : 0,
      duration28InSeconds: visible ? prev.reduce((t, w) => t + w.durationInSeconds, 0) : 0,
      trend: visible && avg > 0 ? Math.round(((cur?.distanceInMeters ?? 0) / avg - 1) * 100) : null,
      weeklyDistance: s.weeklyDistance,
      loadRatio: s.loadRatio,
      form: s.form,
      formBand: s.form === null ? null : formBand(s.form),
      averageRpe: s.effort7.averageRpe,
      flags: s.flags,
      lastActivityDate: s.lastActivityDate,
      goal: goal ? { text: goal.text, raceDate: goal.raceDate, daysToRace } : null,
    };
  });

  const races: TeamRace[] = rows
    .flatMap((r) =>
      r.goal?.raceDate && r.goal.daysToRace !== null
        ? [
            {
              athleteId: r.athleteId,
              displayName: r.displayName,
              goal: r.goal.text,
              raceDate: r.goal.raceDate,
              daysToRace: r.goal.daysToRace,
              phase: racePhase(r.goal.daysToRace),
            },
          ]
        : [],
    )
    .filter((r) => r.daysToRace >= 0 && r.daysToRace <= 26 * 7)
    .sort((a, b) => a.daysToRace - b.daysToRace);

  // Suggestions, most urgent first.
  const names = (pred: (r: TeamAthleteRow) => boolean) =>
    rows.filter(pred).map((r) => r.displayName);
  const flagged = (code: AnalyticsFlag["code"]) =>
    names((r) => r.flags.some((f) => f.code === code));
  const insights: TeamInsight[] = [];
  const high = flagged("load_high");
  if (high.length) insights.push({ code: "load_high", names: high });
  const spikes = flagged("long_run_spike");
  if (spikes.length) insights.push({ code: "spike", names: spikes });
  for (const r of races.filter((x) => x.phase === "taper"))
    insights.push({ code: "taper", name: r.displayName, days: r.daysToRace });
  const tired = names((r) => r.formBand === "risk");
  if (tired.length) insights.push({ code: "fatigued", names: tired });
  const rated = intensity.easy + intensity.moderate + intensity.hard;
  const easyPercent = rated ? Math.round((intensity.easy / rated) * 100) : 0;
  if (rated >= 10)
    insights.push(
      easyPercent < 70
        ? { code: "intensity_balance", easyPercent }
        : { code: "intensity_ok", easyPercent },
    );
  const low = flagged("low_compliance");
  if (low.length) insights.push({ code: "low_compliance", names: low });
  const idle = flagged("inactive");
  if (idle.length) insights.push({ code: "inactive", names: idle });
  const all = rated + intensity.unrated;
  if (all >= 10 && intensity.unrated / all > 0.3)
    insights.push({ code: "unrated", percent: Math.round((intensity.unrated / all) * 100) });
  const lastFull = weeks.at(-2);
  if (lastFull && usualWeek.distanceInMeters > 0) {
    const before = weeks.slice(-6, -2).reduce((s, w) => s + w.distanceInMeters, 0) / 4;
    const jump = before > 0 ? Math.round((lastFull.distanceInMeters / before - 1) * 100) : 0;
    if (jump > 30) insights.push({ code: "volume_jump", percent: jump });
  }
  const nothingToDo = !insights.some((i) => i.code !== "intensity_ok");
  if (nothingToDo && athletes.length > 0) insights.push({ code: "all_good" });

  return {
    today,
    athletes: athletes.length,
    sharing: shared.length,
    kpis: {
      compliance28,
      complianceChange:
        lastFour !== null && fourBefore !== null ? Math.round(lastFour - fourBefore) : null,
      week: {
        distanceInMeters: current?.distanceInMeters ?? 0,
        durationInSeconds: current?.durationInSeconds ?? 0,
        sessions: recent.filter((x) => x.calendarDate >= thisWeek).length,
      },
      usualWeek,
      averageRpe7: rpes.length ? round1(rpes.reduce((s, v) => s + v, 0) / rpes.length) : null,
      trainedLast7: shared.filter((a) =>
        a.analytics.activities.some(
          (x) => x.calendarDate > addDays(today, -7) && x.calendarDate <= today,
        ),
      ).length,
      flagged: rows.filter((r) => r.flags.length > 0).length,
    },
    weeks,
    sportMix: [...mix.values()].sort((a, b) => b.durationInSeconds - a.durationInSeconds),
    intensity,
    load,
    form,
    rhythm,
    rows,
    races,
    insights,
  };
}
