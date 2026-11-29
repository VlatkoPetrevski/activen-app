import type { ProgressDto } from "@activen/contracts";
import type { Kpis } from "@activen/domain";
import { useState } from "react";
import { Segment } from "../ui/Segment.js";
import { useI18n } from "../i18n/I18nContext.js";
import { Empty } from "../ui/States.js";
import { sportLabel } from "./labels.js";

const MIX_COLORS = ["var(--primary)", "var(--teal)", "#7A4FB0", "var(--accent)", "var(--muted)"];

/**
 * Weekly bars (dataviz: one baseline, thin bars, few direct labels). Every bar keeps its date row,
 * so all sit on the same baseline; dates show every other week on long series. Numbers: this week
 * and the highest week, plus a dashed average line; any bar shows its week and value when touched
 * or hovered. The accessible name lists every week.
 */
function Bars({
  values,
  dates,
  format,
  unit,
}: {
  values: number[];
  /** Short start date of each week ("16.11"). */
  dates: string[];
  format(v: number): string;
  unit: string;
}) {
  const { t } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...values, 1);
  const top = values.indexOf(Math.max(...values));
  const current = values.length - 1;
  const avg = values.reduce((a, v) => a + v, 0) / (values.length || 1);
  const sparse = values.length > 8;
  const pct = (v: number) => `${(v / max) * 100}%`;
  const shown = (i: number) => i === current || i === top || i === active;
  return (
    <div className="wbars">
      <div
        className="wbars-plot"
        role="img"
        aria-label={values
          .map((v, i) =>
            t("progress.bars.week", { date: dates[i] ?? "", value: `${format(v)} ${unit}` }),
          )
          .concat(t("progress.bars.average", { value: `${format(avg)} ${unit}` }))
          .join(", ")}
        onPointerLeave={() => setActive(null)}
      >
        {avg > 0 && (
          <div className="wbars-avg" style={{ bottom: pct(avg) }} aria-hidden="true">
            <span className="tiny num">{t("progress.bars.avgShort", { value: format(avg) })}</span>
          </div>
        )}
        {values.map((v, i) => (
          <div
            key={i}
            className={`wbar${i === current ? " current" : ""}${i === active ? " active" : ""}`}
            onPointerEnter={() => setActive(i)}
            onPointerDown={() => setActive(i)}
          >
            <span className="wbar-fill" style={{ height: v > 0 ? pct(v) : "2px" }}>
              {shown(i) && v > 0 && <span className="wbar-value num">{format(v)}</span>}
            </span>
          </div>
        ))}
      </div>
      <div className="wbars-dates" aria-hidden="true">
        {dates.map((d, i) => (
          <span key={i} className={i === active ? "active" : ""}>
            {!sparse || i === active || (current - i) % 2 === 0 ? d : ""}
          </span>
        ))}
      </div>
      <p className="tiny muted wbars-note" aria-live="polite">
        {active !== null
          ? t("progress.bars.week", {
              date: dates[active] ?? "",
              value: `${format(values[active] ?? 0)} ${unit}`,
            })
          : t("progress.bars.hint")}
      </p>
    </div>
  );
}

function Trend({
  now,
  before,
  lowerIsBetter,
}: {
  now: number | null;
  before: number | null;
  lowerIsBetter?: boolean;
}) {
  if (now === null || before === null || before === 0) return null;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.01) return null;
  const good = lowerIsBetter ? change < 0 : change > 0;
  return (
    <span className={`tiny ${good ? "trend-up" : "trend-down"}`}>
      {change > 0 ? "▲" : "▼"} {Math.abs(Math.round(change * 100))}%
    </span>
  );
}

/** Weekly volume and load charts, 4-week KPIs with trend, activity mix. */
export function ProgressView({ data }: { data: ProgressDto }) {
  const { t, f } = useI18n();
  // Compact week start dates "16.11".
  const dates = data.weeks.map((w) => `${Number(w.from.slice(8))}.${Number(w.from.slice(5, 7))}`);
  const k: Kpis = data.last4Weeks;
  const p: Kpis = data.previous4Weeks;
  if (data.weeks.every((w) => w.activityCount === 0)) return <Empty>{t("progress.empty")}</Empty>;
  const totalMix = data.mix.reduce((s, m) => s + m.count, 0) || 1;
  const thisWeek = data.weeks.at(-1);
  return (
    <div className="stack-l">
      <section className="card">
        <div className="card-title">
          <h2>{t("progress.last4")}</h2>
          <span className="tiny muted">{t("progress.vsPrevious")}</span>
        </div>
        <div className="metrics">
          <div className="metric">
            <span className="value">{k.count}</span>
            <span className="label">{t("progress.kpi.count")}</span>
            <Trend now={k.count} before={p.count} />
          </div>
          <div className="metric">
            <span className="value">{f.distance(k.distanceInMeters, 0)}</span>
            <span className="label">{t("progress.kpi.distance")}</span>
            <Trend now={k.distanceInMeters} before={p.distanceInMeters} />
          </div>
          <div className="metric">
            <span className="value">{f.duration(k.durationInSeconds)}</span>
            <span className="label">{t("progress.kpi.time")}</span>
          </div>
          <div className="metric">
            <span className="value">{f.pace(k.paceInSecondsPerKilometer) || "—"}</span>
            <span className="label">{t("progress.kpi.pace")}</span>
            <Trend
              now={k.paceInSecondsPerKilometer}
              before={p.paceInSecondsPerKilometer}
              lowerIsBetter
            />
          </div>
          <div className="metric">
            <span className="value">
              {k.averageHeartRateInBeatsPerMinute
                ? f.heartRate(Math.round(k.averageHeartRateInBeatsPerMinute))
                : "—"}
            </span>
            <span className="label">{t("progress.kpi.hr")}</span>
          </div>
          <div className="metric">
            <span className="value">
              {k.longestDistanceInMeters ? f.distance(k.longestDistanceInMeters, 1) : "—"}
            </span>
            <span className="label">{t("progress.kpi.longest")}</span>
          </div>
        </div>
      </section>
      <div className="segments">
        <Segment
          label={`${t("progress.weeklyDistance")} (${f.distanceUnit})`}
          summary={
            <span className="seg-line">
              <strong>
                {t("progress.weeklyDistance")} ({f.distanceUnit})
              </strong>
              <span className="small muted num">
                {f.distance(thisWeek?.distanceInMeters ?? 0, 1)}
              </span>
            </span>
          }
        >
          <Bars
            values={data.weeks.map((w) => f.distanceValue(w.distanceInMeters))}
            dates={dates}
            format={(v) => f.number(v, 0)}
            unit={f.distanceUnit}
          />
        </Segment>
        <Segment
          label={t("progress.weeklyLoad")}
          summary={
            <span className="seg-line">
              <strong>{t("progress.weeklyLoad")}</strong>
              <span className="small muted num">
                {f.number(thisWeek?.totalTrainingLoad ?? 0, 0)}
              </span>
            </span>
          }
        >
          <Bars
            values={data.weeks.map((w) => w.totalTrainingLoad)}
            dates={dates}
            format={(v) => f.number(v, 0)}
            unit=""
          />
        </Segment>
        {data.mix.length > 0 && (
          <Segment
            label={t("progress.mix")}
            summary={
              <span className="seg-line">
                <strong>{t("progress.mix")}</strong>
                <span className="mix-bar mini" aria-hidden>
                  {data.mix.map((m, i) => (
                    <span
                      key={m.activityType}
                      style={{ flexGrow: m.count, background: MIX_COLORS[i % MIX_COLORS.length] }}
                    />
                  ))}
                </span>
              </span>
            }
          >
            <div className="list">
              {data.mix.map((m, i) => (
                <div key={m.activityType} className="list-item">
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      background: MIX_COLORS[i % MIX_COLORS.length],
                    }}
                  />
                  <span className="grow">{sportLabel(t, m.activityType)}</span>
                  <span className="small muted num">
                    {m.count} · {f.percent((m.count / totalMix) * 100)}
                  </span>
                </div>
              ))}
            </div>
          </Segment>
        )}
      </div>
    </div>
  );
}
