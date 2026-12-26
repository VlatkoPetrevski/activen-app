import type { ActivityDto } from "@activen/contracts";
import { addDays, type ActivityGroup, type LocalDate } from "@activen/domain";
import { useQuery } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { groupOf } from "../lib/plan.js";
import { ActivityLine } from "../pages/Activities.js";
import { Icon } from "../ui/Icon.js";
import { weekRange, type WeekActivities } from "./WeeklyExplorer.js";

/**
 * Progress summary, the Strava way: pick a sport, a metric and a time range; weekly bars for the
 * range with the total against the previous period of the same length; a bar opens that week's
 * activities, and an activity opens its page. Computed from the activities themselves, so every
 * sport (and all together) works the same.
 */

export type SummaryMetric = "distance" | "time" | "elevation" | "count" | "load";
export type SummaryRange = "4w" | "12w" | "24w" | "ytd" | "52w";
type Sport = "all" | ActivityGroup;

const RANGES: SummaryRange[] = ["4w", "12w", "24w", "ytd", "52w"];
const METRICS: SummaryMetric[] = ["distance", "time", "elevation", "count", "load"];
/** Pace makes sense for these (time per km); speed sports show speed. */
const PACE_GROUPS = new Set<Sport>(["running", "walking"]);

export interface Totals {
  count: number;
  distance: number;
  time: number;
  elevation: number;
  load: number;
  /** Time-weighted average heart rate, or null without heart-rate data. */
  hr: number | null;
  longest: number;
}

export function totalsOf(list: readonly ActivityDto[]): Totals {
  let hrTime = 0;
  let hrSum = 0;
  const t: Totals = { count: 0, distance: 0, time: 0, elevation: 0, load: 0, hr: null, longest: 0 };
  for (const a of list) {
    t.count += 1;
    t.distance += a.distanceInMeters ?? 0;
    t.time += a.durationInSeconds;
    t.elevation += a.totalElevationGainInMeters ?? 0;
    t.load += a.trainingLoad ?? 0;
    t.longest = Math.max(t.longest, a.distanceInMeters ?? 0);
    if (a.averageHeartRateInBeatsPerMinute) {
      hrTime += a.durationInSeconds;
      hrSum += a.averageHeartRateInBeatsPerMinute * a.durationInSeconds;
    }
  }
  t.hr = hrTime > 0 ? hrSum / hrTime : null;
  return t;
}

export function metricOf(t: Totals, m: SummaryMetric): number {
  return m === "distance"
    ? t.distance
    : m === "time"
      ? t.time
      : m === "elevation"
        ? t.elevation
        : m === "count"
          ? t.count
          : t.load;
}

/** How many weeks a range covers, ending with the current week (YTD: from the year's first week). */
export function weeksIn(range: SummaryRange, currentWeek: LocalDate): number {
  if (range === "ytd") {
    const jan1 = `${currentWeek.slice(0, 4)}-01-01`;
    const days = (Date.parse(`${currentWeek}T00:00:00Z`) - Date.parse(`${jan1}T00:00:00Z`)) / 864e5;
    return Math.max(1, Math.floor(days / 7) + 1);
  }
  return { "4w": 4, "12w": 12, "24w": 24, "52w": 52 }[range];
}

function Trend({
  now,
  before,
  lowerIsBetter,
}: {
  now: number;
  before: number;
  lowerIsBetter?: boolean;
}) {
  if (before === 0 || now === 0) return null;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.01) return null;
  const good = lowerIsBetter ? change < 0 : change > 0;
  return (
    <span className={`tiny ${good ? "trend-up" : "trend-down"}`}>
      {change > 0 ? "▲" : "▼"} {Math.abs(Math.round(change * 100))}%
    </span>
  );
}

export function ProgressSummary({
  activities,
  currentWeek,
}: {
  activities: WeekActivities;
  /** Monday of the current week. */
  currentWeek: LocalDate;
}) {
  const { t, f } = useI18n();
  const listId = useId();
  // Two years: the longest range plus the period before it, for the comparison.
  const from = addDays(currentWeek, -7 * 103);
  const to = addDays(currentWeek, 6);
  const query = useQuery({
    queryKey: [...activities.key, "summary", from],
    queryFn: () => activities.load(from, to),
  });
  const all = useMemo(() => (query.data ?? []).filter((a) => !a.deleted), [query.data]);

  // Sports of the last 52 weeks, most used first (Strava shows only those).
  const sports = useMemo(() => {
    const since = addDays(currentWeek, -7 * 51);
    const counts = new Map<ActivityGroup, number>();
    for (const a of all) {
      if (a.calendarDate < since) continue;
      const g = groupOf(a.activityType);
      if (g !== "rest") counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [all, currentWeek]);

  const [chosenSport, setSport] = useState<Sport | null>(null);
  const sport: Sport = chosenSport ?? sports[0] ?? "all";
  const [range, setRange] = useState<SummaryRange>("4w");
  const [chosenMetric, setMetric] = useState<SummaryMetric | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const ofSport = useMemo(
    () => (sport === "all" ? all : all.filter((a) => groupOf(a.activityType) === sport)),
    [all, sport],
  );
  const hasDistance = ofSport.some((a) => (a.distanceInMeters ?? 0) > 0);
  const hasElevation = ofSport.some((a) => (a.totalElevationGainInMeters ?? 0) > 0);
  const hasLoad = ofSport.some((a) => (a.trainingLoad ?? 0) > 0);
  const usable = (m: SummaryMetric) =>
    m === "distance"
      ? hasDistance
      : m === "elevation"
        ? hasElevation
        : m === "load"
          ? hasLoad
          : true;
  // Indoor or strength sports have no distance: time is their measure (as on Strava).
  const metric: SummaryMetric =
    chosenMetric && usable(chosenMetric) ? chosenMetric : hasDistance ? "distance" : "time";

  const n = weeksIn(range, currentWeek);
  const starts = Array.from({ length: n }, (_, i) => addDays(currentWeek, -7 * (n - 1 - i)));
  const weeks = starts.map((start) => {
    const end = addDays(start, 6);
    const list = ofSport.filter((a) => a.calendarDate >= start && a.calendarDate <= end);
    return { start, end, list, totals: totalsOf(list) };
  });
  const rangeStart = starts[0] ?? currentWeek;
  const prevStart = addDays(rangeStart, -7 * n);
  const now = totalsOf(ofSport.filter((a) => a.calendarDate >= rangeStart && a.calendarDate <= to));
  const before = totalsOf(
    ofSport.filter((a) => a.calendarDate >= prevStart && a.calendarDate < rangeStart),
  );

  const fmt = (m: SummaryMetric, v: number, short = false) =>
    m === "distance"
      ? f.distance(v, short || v >= 100_000 ? 0 : 1)
      : m === "time"
        ? short
          ? `${f.number(v / 3600, v < 36_000 ? 1 : 0)} h`
          : f.duration(v)
        : m === "elevation"
          ? `${f.number(v, 0)} m`
          : f.number(v, 0);
  const values = weeks.map((w) => metricOf(w.totals, metric));
  const max = Math.max(...values, 1);
  const pace = PACE_GROUPS.has(sport) && now.distance > 0 ? now.time / (now.distance / 1000) : null;
  const pacePrev =
    PACE_GROUPS.has(sport) && before.distance > 0 ? before.time / (before.distance / 1000) : null;
  const shown = open !== null ? weeks[open] : undefined;
  const sportName = (s: Sport) => (s === "all" ? t("progress.sum.allSports") : t(`group.${s}`));

  if (query.data === null) return null;
  return (
    <section className="card stack ps" aria-labelledby={`${listId}-h`}>
      <div className="card-title" style={{ marginBottom: 0 }}>
        <h2 id={`${listId}-h`}>{t("progress.sum.title")}</h2>
        <span className="tiny muted">{t("progress.sum.vsPrevious")}</span>
      </div>

      <div className="ps-filters">
        <div className="chips" role="group" aria-label={t("progress.sum.sport")}>
          {(["all", ...sports] as Sport[]).map((s) => (
            <button
              key={s}
              type="button"
              className="chip chip-button"
              aria-pressed={s === sport}
              onClick={() => {
                setSport(s);
                setOpen(null);
              }}
            >
              {sportName(s)}
            </button>
          ))}
        </div>
        <div className="ps-filter-line">
          <div className="segmented ps-seg" role="group" aria-label={t("progress.sum.metric")}>
            {METRICS.filter(usable).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === metric}
                onClick={() => setMetric(m)}
              >
                {t(`progress.sum.metric.${m}`)}
              </button>
            ))}
          </div>
          <div className="segmented ps-seg" role="group" aria-label={t("progress.sum.range")}>
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={r === range}
                onClick={() => {
                  setRange(r);
                  setOpen(null);
                }}
              >
                {t(`progress.sum.range.${r}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {query.isPending ? (
        <p className="small muted">{t("common.loading")}</p>
      ) : (
        <>
          <div className="ps-headline">
            <span className="ps-total num">{fmt(metric, metricOf(now, metric))}</span>
            <Trend now={metricOf(now, metric)} before={metricOf(before, metric)} />
            {metricOf(before, metric) > 0 && (
              <span className="small muted">
                {t("progress.sum.before", { value: fmt(metric, metricOf(before, metric)) })}
              </span>
            )}
          </div>

          <div className="ps-chart">
            <div
              className={`ps-bars${n > 24 ? " dense" : ""}`}
              role="group"
              aria-label={t("progress.sum.weeks", { count: n })}
            >
              {weeks.map((w, i) => (
                <button
                  key={w.start}
                  type="button"
                  className={`ps-bar${i === n - 1 ? " current" : ""}${i === open ? " open" : ""}`}
                  aria-pressed={i === open}
                  aria-label={`${t("progress.week.word")} ${weekRange(w.start, w.end)}: ${fmt(metric, values[i] ?? 0)}`}
                  onClick={() => setOpen(i === open ? null : i)}
                >
                  <span
                    className="ps-fill"
                    style={{ height: values[i] ? `${((values[i] ?? 0) / max) * 100}%` : "2px" }}
                  />
                </button>
              ))}
            </div>
            <div className="ps-axis tiny muted" aria-hidden="true">
              <span>{weekRange(rangeStart, addDays(rangeStart, 6))}</span>
              {n > 2 && <span>{weekRange(currentWeek, addDays(currentWeek, 6))}</span>}
            </div>
            <span className="ps-max tiny muted" aria-hidden="true">
              {fmt(metric, max === 1 && values.every((v) => v === 0) ? 0 : max, true)}
            </span>
          </div>

          <div className="metrics ps-metrics">
            <div className="metric">
              <span className="value">{now.count}</span>
              <span className="label">{t("progress.sum.metric.count")}</span>
              <Trend now={now.count} before={before.count} />
            </div>
            {hasDistance && (
              <div className="metric">
                <span className="value">{f.distance(now.distance, 0)}</span>
                <span className="label">{t("progress.kpi.distance")}</span>
                <Trend now={now.distance} before={before.distance} />
              </div>
            )}
            <div className="metric">
              <span className="value">{f.duration(now.time)}</span>
              <span className="label">{t("progress.kpi.time")}</span>
              <Trend now={now.time} before={before.time} />
            </div>
            {hasElevation && (
              <div className="metric">
                <span className="value">{f.number(now.elevation, 0)} m</span>
                <span className="label">{t("progress.sum.metric.elevation")}</span>
                <Trend now={now.elevation} before={before.elevation} />
              </div>
            )}
            {pace !== null && (
              <div className="metric">
                <span className="value">{f.pace(pace)}</span>
                <span className="label">{t("progress.kpi.pace")}</span>
                {pacePrev !== null && <Trend now={pace} before={pacePrev} lowerIsBetter />}
              </div>
            )}
            <div className="metric">
              <span className="value">{now.hr ? f.heartRate(Math.round(now.hr)) : "—"}</span>
              <span className="label">{t("progress.kpi.hr")}</span>
            </div>
            {hasDistance && (
              <div className="metric">
                <span className="value">{now.longest ? f.distance(now.longest, 1) : "—"}</span>
                <span className="label">{t("progress.sum.longest")}</span>
              </div>
            )}
            {hasLoad && (
              <div className="metric">
                <span className="value">{f.number(now.load, 0)}</span>
                <span className="label">{t("progress.sum.metric.load")}</span>
                <Trend now={now.load} before={before.load} />
              </div>
            )}
          </div>

          {shown && (
            <section className="ps-week stack" aria-labelledby={`${listId}-w`}>
              <div className="row-between">
                <h3 id={`${listId}-w`}>
                  {t("progress.week.title", { range: weekRange(shown.start, shown.end) })}
                  {" · "}
                  {sportName(sport)}
                </h3>
                <button
                  type="button"
                  className="close-btn"
                  aria-label={t("common.close")}
                  onClick={() => setOpen(null)}
                >
                  <Icon name="close" size={20} />
                </button>
              </div>
              <p className="small muted num">
                {[
                  `${shown.totals.count} × ${sportName(sport)}`,
                  shown.totals.distance > 0 ? f.distance(shown.totals.distance, 1) : null,
                  f.duration(shown.totals.time),
                  shown.totals.elevation > 0 ? `${f.number(shown.totals.elevation, 0)} m` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {shown.list.length === 0 ? (
                <p className="small muted">{t("progress.week.none")}</p>
              ) : (
                <ul className="activity-lines">
                  {[...shown.list]
                    .sort((a, b) => b.startTimeInSeconds - a.startTimeInSeconds)
                    .map((a) => (
                      <ActivityLine
                        key={a.id}
                        activity={a}
                        dayLabel={f.date(a.calendarDate, "weekday")}
                        shortDay={f.date(a.calendarDate, "weekdayShort")}
                        href={activities.href(a)}
                      />
                    ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}
