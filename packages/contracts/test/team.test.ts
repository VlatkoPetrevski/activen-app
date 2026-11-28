import { addDays, type LocalDate } from "@activen/domain";
import { describe, expect, it } from "vitest";
import {
  analyticsRange,
  athleteAnalytics,
  coachBucket,
  foldSmallRegions,
  formBand,
  goalView,
  percentOf,
  racePhase,
  teamInsights,
  type ActivityDto,
  type AthleteAnalyticsDto,
  type CalendarDto,
  type PlanEntryDto,
} from "../src/index.js";

const today = "2026-11-19" as LocalDate; // Thursday

const act = (id: string, date: LocalDate, km: number, extra: Partial<ActivityDto> = {}) =>
  ({
    id,
    athleteId: "a",
    source: { vendor: "garmin", externalId: id },
    activityName: id,
    activityType: "RUNNING",
    calendarDate: date,
    startTimeInSeconds: Date.parse(`${date}T06:30:00Z`) / 1000,
    startTimeOffsetInSeconds: 3600,
    distanceInMeters: km * 1000,
    durationInSeconds: km * 330,
    movingDurationInSeconds: null,
    totalElevationGainInMeters: 0,
    trainingLoad: 60,
    averageHeartRateInBeatsPerMinute: null,
    maxHeartRateInBeatsPerMinute: null,
    averagePowerInWatts: null,
    activeKilocalories: null,
    gearName: null,
    isRace: false,
    deleted: false,
    feedback: null,
    ...extra,
  }) as ActivityDto;

const rpe = (perceivedEffort: number) => ({
  perceivedEffort,
  feel: 3,
  comment: null,
  source: "athlete" as const,
  updatedAt: "",
});

/**
 * An athlete with a session planned every other day; `done` says which are done, `rpeOf` rates
 * them and `lastWeekKm` makes the last week bigger.
 */
function athlete(
  id: string,
  name: string,
  opts: { visible?: boolean; rpeOf?: (i: number) => number; lastWeekKm?: number } = {},
): AthleteAnalyticsDto {
  const visible = opts.visible ?? true;
  const { from, to } = analyticsRange(today);
  const entries: PlanEntryDto[] = [];
  const activities: ActivityDto[] = [];
  const links: CalendarDto["links"] = [];
  let i = 0;
  for (let d = from; d <= to; d = addDays(d, 2), i++) {
    const pid = `${id}-p${d}`;
    entries.push({
      id: pid,
      athleteId: id,
      calendarDate: d,
      kind: "workout",
      description: "10 km",
      plannedActivityType: "RUNNING",
      plannedDistanceInMeters: 10_000,
      plannedDurationInSeconds: 3300,
      notes: null,
      sequence: 0,
      version: 1,
    });
    if (d < today) {
      const recent = d > addDays(today, -7);
      const a = act(`${id}-a${d}`, d, recent && opts.lastWeekKm ? opts.lastWeekKm : 10, {
        athleteId: id,
        feedback: opts.rpeOf ? rpe(opts.rpeOf(i)) : null,
      });
      activities.push(a);
      links.push({ planEntryId: pid, activityId: a.id, reason: "auto_single", warning: null });
    } else
      links.push({ planEntryId: pid, activityId: null, reason: "no_candidate", warning: null });
  }
  activities.push(
    act(`${id}-bike`, addDays(today, -3), 30, {
      athleteId: id,
      activityType: "CYCLING",
      startTimeInSeconds: Date.parse(`${addDays(today, -3)}T17:00:00Z`) / 1000,
    }),
  );
  const calendar: CalendarDto = {
    athleteId: id,
    from,
    to,
    entries,
    activities: visible ? activities : [],
    links: visible ? links : links.map((l) => ({ ...l, activityId: null })),
    activitiesVisible: visible,
  };
  return athleteAnalytics({
    athleteId: id,
    displayName: name,
    scopes: visible ? ["activities"] : [],
    calendar,
    today,
    wellness: null,
  });
}

const goal = (text: string, raceDate: LocalDate | null) =>
  goalView({ text, raceDate, setBy: null, updatedAt: "2026-11-01T00:00:00Z" });

describe("team insights", () => {
  const easy = athlete("a", "Ана", { rpeOf: () => 3 });
  const hard = athlete("b", "Бојан", { rpeOf: (i) => (i % 2 ? 8 : 6), lastWeekKm: 22 });
  const hidden = athlete("c", "Цвета", { visible: false });
  const team = teamInsights({
    today,
    athletes: [
      { analytics: easy, goal: goal("Маратон за 3:30", addDays(today, 10)) },
      { analytics: hard, goal: goal("10k за 45 мин", addDays(today, 60)) },
      { analytics: hidden, goal: null },
    ],
  });

  it("counts athletes and who shares activities", () => {
    expect(team.athletes).toBe(3);
    expect(team.sharing).toBe(2);
  });

  it("adds up plan and activities of the athletes who share them", () => {
    const lastFull = team.weeks.at(-2)!;
    const ofEasy = easy.weeks.find((w) => w.weekStart === lastFull.weekStart)!;
    const ofHard = hard.weeks.find((w) => w.weekStart === lastFull.weekStart)!;
    expect(lastFull.distanceInMeters).toBe(ofEasy.distanceInMeters + ofHard.distanceInMeters);
    expect(lastFull.sessionsPlanned).toBe(ofEasy.sessionsPlanned + ofHard.sessionsPlanned);
    expect(team.weeks).toHaveLength(12);
    expect(team.weeks.at(-1)!.weekStart).toBe("2026-11-16");
  });

  it("splits the last 28 days by sport and effort", () => {
    expect(team.sportMix.map((s) => s.group)).toEqual(["running", "cycling"]);
    expect(team.sportMix[1]!.count).toBe(2);
    const total = team.intensity.easy + team.intensity.moderate + team.intensity.hard;
    expect(total).toBeGreaterThan(10);
    expect(team.intensity.unrated).toBe(2); // the two bike rides
  });

  it("puts every athlete in one load and one form bucket", () => {
    const sum = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);
    expect(sum(team.load)).toBe(3);
    expect(sum(team.form)).toBe(3);
    expect(team.load.unknown).toBe(1);
  });

  it("knows when the team trains (local time of day)", () => {
    // Runs start 07:30 local (06:30Z + 1 h); the rides 18:00 local.
    const morning = team.rhythm.reduce((s, day) => s + day[0]!, 0);
    const afternoon = team.rhythm.reduce((s, day) => s + day[2]!, 0);
    const evening = team.rhythm.reduce((s, day) => s + day[3]!, 0);
    expect(morning).toBeGreaterThan(0);
    expect(afternoon).toBe(2);
    expect(evening).toBe(0);
    // The rides were on Monday (today − 3 is Monday 16.11).
    expect(team.rhythm[0]![2]).toBe(2);
  });

  it("lists upcoming races with their phase and suggests the taper", () => {
    expect(team.races.map((r) => [r.displayName, r.daysToRace, r.phase])).toEqual([
      ["Ана", 10, "taper"],
      ["Бојан", 60, "build"],
    ]);
    expect(team.insights).toContainEqual({ code: "taper", name: "Ана", days: 10 });
  });

  it("flags a hard-heavy intensity mix (polarized training aims at ~80 % easy)", () => {
    const balance = team.insights.find((i) => i.code === "intensity_balance");
    expect(balance).toBeDefined();
    if (balance?.code === "intensity_balance") expect(balance.easyPercent).toBeLessThan(70);
  });

  it("gives each athlete a row with compliance, trend and goal", () => {
    const b = team.rows.find((r) => r.athleteId === "b")!;
    expect(b.compliance).toBe(100);
    expect(b.trend).toBeGreaterThan(0);
    expect(b.goal?.daysToRace).toBe(60);
    const c = team.rows.find((r) => r.athleteId === "c")!;
    expect(c.weekDistanceInMeters).toBe(0);
    expect(c.trend).toBeNull();
    expect(c.compliance).toBeNull();
  });

  it("says all is well for a calm, easy team", () => {
    const calm = teamInsights({
      today,
      athletes: [{ analytics: athlete("a", "Ана", { rpeOf: () => 3 }), goal: null }],
    });
    expect(calm.insights.map((i) => i.code)).toEqual(["intensity_ok", "all_good"]);
  });

  it("handles an empty team", () => {
    const empty = teamInsights({ today, athletes: [] });
    expect(empty.athletes).toBe(0);
    expect(empty.insights).toEqual([]);
    expect(empty.kpis.complianceChange).toBeNull();
  });
});

describe("bands and buckets", () => {
  it("reads form like the Performance Management Chart", () => {
    expect([30, 10, 0, -20, -40].map(formBand)).toEqual([
      "transition",
      "fresh",
      "neutral",
      "optimal",
      "risk",
    ]);
  });

  it("names the race phase from the days left", () => {
    expect([0, 14, 15, 42, 100, 200].map(racePhase)).toEqual([
      "taper",
      "taper",
      "peak",
      "peak",
      "build",
      "base",
    ]);
  });

  it("groups coaches by team size", () => {
    expect([0, 1, 2, 5, 6, 10, 11, 40].map(coachBucket)).toEqual([
      "0",
      "1",
      "2-5",
      "2-5",
      "6-10",
      "6-10",
      "11+",
      "11+",
    ]);
  });

  it("folds small regions into other and computes percentages", () => {
    const rows = foldSmallRegions([
      { country: "MK", continent: "europe", users: 10, athletes: 8, coaches: 2, newUsers30: 3 },
      { country: "RS", continent: "europe", users: 2, athletes: 2, coaches: 0, newUsers30: 1 },
      { country: null, continent: "other", users: 1, athletes: 1, coaches: 0, newUsers30: 0 },
      { country: "BG", continent: "europe", users: 4, athletes: 3, coaches: 1, newUsers30: 0 },
    ]);
    expect(rows.map((r) => [r.country, r.users])).toEqual([
      ["MK", 10],
      ["BG", 4],
      [null, 3],
    ]);
    expect(percentOf(1, 3)).toBe(33.3);
    expect(percentOf(1, 0)).toBeNull();
  });
});
