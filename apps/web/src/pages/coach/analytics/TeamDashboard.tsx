import type { FormBand, TeamAthleteRow, TeamInsight, TeamInsightsDto } from "@activen/contracts";
import type { Formatter } from "@activen/i18n";
import { addDays } from "@activen/domain";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useApi } from "../../../api/ApiContext.js";
import { useI18n, type T } from "../../../i18n/I18nContext.js";
import { FormBadge, LoadChip } from "../../../training/AnalyticsCharts.js";
import {
  BarList,
  ChartCard,
  Columns,
  Donut,
  Heatmap,
  StatTile,
  SERIES,
} from "../../../ui/charts.js";
import { Icon } from "../../../ui/Icon.js";
import { QueryView } from "../../../ui/States.js";
import { HelpHeading } from "../../../ui/HelpHeading.js";
import { TableScroll } from "../../../ui/TableScroll.js";

const LOAD_COLORS = {
  low: "var(--zone-2)",
  optimal: "var(--good)",
  elevated: "var(--accent)",
  high: "var(--bad)",
  unknown: "var(--border)",
} as const;

const FORM_COLORS: Record<FormBand | "unknown", string> = {
  transition: "var(--seq-2)",
  fresh: "var(--good)",
  neutral: "var(--zone-1)",
  optimal: "var(--seq-4)",
  risk: "var(--bad)",
  unknown: "var(--border)",
};

const INTENSITY_COLORS = {
  easy: "var(--zone-2)",
  moderate: "var(--zone-4)",
  hard: "var(--zone-5)",
  unrated: "var(--border)",
} as const;

const names = (list: string[]) => list.join(", ");

export function insightText(t: T, i: TeamInsight): string {
  switch (i.code) {
    case "load_high":
      return t("team.insight.load_high", { names: names(i.names) });
    case "spike":
      return t("team.insight.spike", { names: names(i.names) });
    case "taper":
      return t("team.insight.taper", { name: i.name, days: i.days });
    case "fatigued":
      return t("team.insight.fatigued", { names: names(i.names) });
    case "intensity_balance":
      return t("team.insight.intensity_balance", { percent: i.easyPercent });
    case "intensity_ok":
      return t("team.insight.intensity_ok", { percent: i.easyPercent });
    case "low_compliance":
      return t("team.insight.low_compliance", { names: names(i.names) });
    case "inactive":
      return t("team.insight.inactive", { names: names(i.names) });
    case "unrated":
      return t("team.insight.unrated", { percent: i.percent });
    case "volume_jump":
      return t("team.insight.volume_jump", { percent: i.percent });
    case "all_good":
      return t("team.insight.all_good");
  }
}

const insightTone = (i: TeamInsight) =>
  i.code === "load_high" || i.code === "spike" || i.code === "fatigued"
    ? "bad"
    : i.code === "intensity_ok" || i.code === "all_good"
      ? "good"
      : "warn";

const weekLabel = (f: Formatter, d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;

const signed = (f: Formatter, n: number, unit = "%") =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${f.number(Math.abs(n), 0)}${unit}`;

type SortKey = "name" | "compliance" | "week" | "four" | "trend" | "load" | "form" | "race";

function AthletesTable({ rows }: { rows: TeamAthleteRow[] }) {
  const { t, f } = useI18n();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "load", desc: true });
  const sorted = useMemo(() => {
    const val = (r: TeamAthleteRow): number | string => {
      switch (sort.key) {
        case "name":
          return r.displayName;
        case "compliance":
          return r.compliance ?? -1;
        case "week":
          return r.weekDistanceInMeters;
        case "four":
          return r.distance28InMeters;
        case "trend":
          return r.trend ?? -999;
        case "load":
          return r.loadRatio?.value ?? -1;
        case "form":
          return r.form ?? -999;
        case "race":
          return r.goal?.daysToRace ?? 9999;
      }
    };
    return [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
      return sort.desc ? -c : c;
    });
  }, [rows, sort]);
  const head = (key: SortKey, label: string) => (
    <th
      scope="col"
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
      >
        {label}
        {sort.key === key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
  return (
    <TableScroll title={t("team.table.title")}>
      <table className="team-table">
        <caption className="sr-only">{t("team.table.title")}</caption>
        <thead>
          <tr>
            {head("name", t("team.col.athlete"))}
            {head("compliance", t("team.col.compliance"))}
            {head("week", t("team.col.week"))}
            {head("four", t("team.col.four"))}
            {head("trend", t("team.col.trend"))}
            {head("load", t("team.col.load"))}
            {head("form", t("team.col.form"))}
            <th scope="col">RPE</th>
            {head("race", t("team.col.race"))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.athleteId}>
              <td>
                <Link to={`/coach/analytics/${r.athleteId}`}>{r.displayName}</Link>
                {r.flags.length > 0 && (
                  <span className="chip warn" style={{ marginLeft: 6 }}>
                    <Icon name="alert" size={12} /> {r.flags.length}
                  </span>
                )}
                {!r.activitiesVisible && (
                  <span className="chip" style={{ marginLeft: 6 }}>
                    <Icon name="lock" size={12} /> {t("analytics.notShared")}
                  </span>
                )}
              </td>
              <td className="num">{r.compliance === null ? "—" : `${r.compliance}%`}</td>
              <td className="num">
                {r.activitiesVisible ? f.distance(r.weekDistanceInMeters, 1) : "—"}
              </td>
              <td className="num">
                {r.activitiesVisible ? f.distance(r.distance28InMeters, 0) : "—"}
              </td>
              <td className="num">
                {r.trend === null ? (
                  "—"
                ) : (
                  <span className={`delta ${Math.abs(r.trend) > 30 ? "bad" : "flat"}`}>
                    {signed(f, r.trend)}
                  </span>
                )}
              </td>
              <td>
                {r.loadRatio ? (
                  <LoadChip ratio={r.loadRatio.value} level={r.loadRatio.level} />
                ) : (
                  "—"
                )}
              </td>
              <td>{r.form === null ? "—" : <FormBadge form={r.form} />}</td>
              <td className="num">{r.averageRpe === null ? "—" : f.number(r.averageRpe, 1)}</td>
              <td className="num">
                {r.goal?.daysToRace != null && r.goal.daysToRace >= 0
                  ? t("team.daysTo", { days: r.goal.daysToRace })
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** The team at a glance: numbers, suggestions, races, charts and a sortable table. */
export function TeamDashboard({ data }: { data: TeamInsightsDto }) {
  const { t, f } = useI18n();
  const k = data.kpis;
  const compliance = k.compliance28.planned
    ? Math.round((k.compliance28.done / k.compliance28.planned) * 100)
    : null;
  const usual = k.usualWeek.distanceInMeters;
  // Compare this week so far with the usual week up to the same weekday.
  const dayOfWeek = ((new Date(`${data.today}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const pace =
    usual > 0 ? Math.round((k.week.distanceInMeters / ((usual * dayOfWeek) / 7) - 1) * 100) : null;
  const weeks = data.weeks.map((w) => weekLabel(f, w.weekStart));
  const dist = (m: number) => f.number(f.distanceValue(m), 0);
  const sport = data.sportMix.slice(0, 5);
  const otherSport = data.sportMix.slice(5).reduce((s, g) => s + g.durationInSeconds, 0);
  const days = Array.from({ length: 7 }, (_, i) =>
    f.date(addDays("2026-11-16", i), "weekdayShort"),
  );

  return (
    <div className="stack-l">
      <div className="kpi-tiles">
        <StatTile
          label={t("team.kpi.athletes")}
          value={String(data.athletes)}
          detail={t("team.kpi.sharing", { count: data.sharing })}
        />
        <StatTile
          label={t("team.kpi.compliance")}
          value={compliance === null ? "—" : `${compliance}%`}
          delta={
            k.complianceChange === null
              ? null
              : { value: k.complianceChange, text: signed(f, k.complianceChange, " pp") }
          }
          detail={t("team.kpi.vsBefore")}
        />
        <StatTile
          label={t("team.kpi.week")}
          value={f.distance(k.week.distanceInMeters, 0)}
          delta={pace === null ? null : { value: pace, text: signed(f, pace) }}
          detail={t("team.kpi.vsUsual", { usual: f.distance(usual, 0) })}
        />
        <StatTile
          label={t("team.kpi.time")}
          value={f.totalTime(k.week.durationInSeconds)}
          detail={t("team.kpi.sessions", { count: k.week.sessions })}
        />
        <StatTile
          label={t("team.kpi.rpe")}
          value={k.averageRpe7 === null ? "—" : f.number(k.averageRpe7, 1)}
          detail={t("team.kpi.trained", { count: k.trainedLast7, total: data.sharing })}
        />
        <StatTile
          label={t("team.kpi.attention")}
          value={String(k.flagged)}
          detail={t("team.kpi.attentionHint")}
        />
      </div>

      <div className="dash-grid">
        <ChartCard
          title={t("team.insights")}
          help="teamInsights"
          subtitle={t("team.insights.hint")}
          className="span-7"
        >
          {data.insights.length === 0 ? (
            <p className="small muted">{t("team.insights.none")}</p>
          ) : (
            <ul className="insight-list">
              {data.insights.map((i, n) => (
                <li key={`${i.code}-${n}`} className={insightTone(i)}>
                  <Icon name={insightTone(i) === "good" ? "check" : "alert"} size={16} />
                  <span>{insightText(t, i)}</span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
        <ChartCard
          title={t("team.races")}
          help="teamRaces"
          subtitle={t("team.races.hint")}
          className="span-5"
        >
          {data.races.length === 0 ? (
            <p className="small muted">{t("team.races.none")}</p>
          ) : (
            <ul className="race-list">
              {data.races.map((r) => (
                <li key={r.athleteId}>
                  <span className="race-days">
                    <strong className="num">{r.daysToRace}</strong>
                    <span className="tiny">{t("team.days")}</span>
                  </span>
                  <span>
                    <Link to={`/coach/athletes/${r.athleteId}`}>
                      <strong>{r.displayName}</strong>
                    </Link>
                    <span className="small muted" style={{ display: "block" }}>
                      {r.goal} · {f.date(r.raceDate, "dayMonth")}
                    </span>
                  </span>
                  <span className={`chip ${r.phase === "taper" ? "teal" : ""}`}>
                    {t(`team.phase.${r.phase}`)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>

        <ChartCard
          title={t("team.volume")}
          help="teamVolume"
          subtitle={t("team.volume.hint", { unit: f.distanceUnit })}
          className="span-7"
        >
          <Columns
            categories={weeks}
            label={t("team.volume")}
            format={dist}
            series={[
              {
                key: "distance",
                label: t("team.volume.distance", { unit: f.distanceUnit }),
                values: data.weeks.map((w) => w.distanceInMeters),
                color: SERIES[0],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("team.plan")}
          help="teamPlan"
          subtitle={t("team.plan.hint")}
          className="span-5"
        >
          <Columns
            categories={weeks}
            label={t("team.plan")}
            series={[
              {
                key: "planned",
                label: t("team.plan.planned"),
                values: data.weeks.map((w) => w.sessionsPlanned),
                color: "var(--muted)",
                outline: true,
              },
              {
                key: "done",
                label: t("team.plan.done"),
                values: data.weeks.map((w) => w.sessionsDone),
                color: SERIES[2],
              },
            ]}
          />
        </ChartCard>

        <ChartCard
          title={t("team.sport")}
          help="teamSport"
          subtitle={t("team.last28")}
          className="span-4"
        >
          <Donut
            label={t("team.sport")}
            format={(s) => f.totalTime(s)}
            center={t("charts.hours", {
              hours: f.number(data.sportMix.reduce((s, g) => s + g.durationInSeconds, 0) / 3600, 0),
            })}
            centerLabel={t("team.sport.total")}
            data={[
              ...sport.map((g, i) => ({
                key: g.group,
                label: t(`group.${g.group}` as "group.running"),
                value: g.durationInSeconds,
                color: SERIES[i],
              })),
              ...(otherSport > 0
                ? [
                    {
                      key: "rest",
                      label: t("group.other"),
                      value: otherSport,
                      color: "var(--zone-1)",
                    },
                  ]
                : []),
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("team.intensity")}
          help="teamIntensity"
          subtitle={t("team.intensity.hint")}
          className="span-4"
        >
          <Donut
            label={t("team.intensity")}
            centerLabel={t("team.intensity.sessions")}
            data={(["easy", "moderate", "hard", "unrated"] as const).map((key) => ({
              key,
              label: t(`team.intensity.${key}`),
              value: data.intensity[key],
              color: INTENSITY_COLORS[key],
            }))}
          />
        </ChartCard>
        <ChartCard
          title={t("team.load")}
          help="teamLoad"
          subtitle={t("team.load.hint")}
          className="span-4"
        >
          <Donut
            label={t("team.load")}
            centerLabel={t("team.athletes")}
            data={(["optimal", "low", "elevated", "high", "unknown"] as const).map((key) => ({
              key,
              label: t(`team.load.${key}`),
              value: data.load[key],
              color: LOAD_COLORS[key],
            }))}
          />
        </ChartCard>

        <ChartCard
          title={t("team.form")}
          help="teamForm"
          subtitle={t("team.form.hint")}
          className="span-5"
        >
          <Donut
            label={t("team.form")}
            centerLabel={t("team.athletes")}
            data={(["fresh", "neutral", "optimal", "risk", "transition", "unknown"] as const).map(
              (key) => ({
                key,
                label: t(`team.form.${key}`),
                value: data.form[key],
                color: FORM_COLORS[key],
              }),
            )}
          />
        </ChartCard>
        <ChartCard
          title={t("team.rhythm")}
          help="teamRhythm"
          subtitle={t("team.rhythm.hint")}
          className="span-7"
        >
          <Heatmap
            label={t("team.rhythm")}
            rows={days}
            columns={(["morning", "midday", "afternoon", "evening"] as const).map((b) =>
              t(`team.block.${b}`),
            )}
            values={data.rhythm}
          />
        </ChartCard>

        <ChartCard
          title={t("team.compliance")}
          help="teamCompliance"
          subtitle={t("team.last28")}
          className="span-5"
        >
          <BarList
            label={t("team.compliance")}
            max={100}
            rows={[...data.rows]
              .filter((r) => r.compliance !== null)
              .sort((a, b) => (a.compliance ?? 0) - (b.compliance ?? 0))
              .map((r) => ({
                key: r.athleteId,
                label: r.displayName,
                value: r.compliance ?? 0,
                display: `${r.compliance}%`,
                tone:
                  (r.compliance ?? 0) >= 85 ? "good" : (r.compliance ?? 0) >= 70 ? "warn" : "bad",
              }))}
          />
        </ChartCard>
        <ChartCard
          title={t("team.leaders")}
          help="teamLeaders"
          subtitle={t("team.leaders.hint")}
          className="span-7"
        >
          <BarList
            label={t("team.leaders")}
            color={SERIES[0]}
            rows={[...data.rows]
              .filter((r) => r.activitiesVisible)
              .sort((a, b) => b.distance28InMeters - a.distance28InMeters)
              .map((r) => ({
                key: r.athleteId,
                label: r.displayName,
                value: r.distance28InMeters,
                display: f.distance(r.distance28InMeters, 0),
              }))}
          />
        </ChartCard>
      </div>

      <section className="stack">
        <HelpHeading className="section-title" topic="teamTable" title={t("team.table.title")} />
        <section className="card">
          <AthletesTable rows={data.rows} />
        </section>
      </section>
      <p className="tiny muted">{t("team.sources")}</p>
    </div>
  );
}

/** Loads the team dashboard (the top of the coach's analytics). */
export function TeamDashboardSection() {
  const api = useApi();
  const query = useQuery({ queryKey: ["coach", "insights"], queryFn: () => api.coachInsights() });
  return (
    <QueryView query={query}>
      {(data) => (data.athletes ? <TeamDashboard data={data} /> : null)}
    </QueryView>
  );
}
