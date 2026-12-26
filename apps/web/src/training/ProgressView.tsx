import type { ProgressDto } from "@activen/contracts";
import type { Kpis } from "@activen/domain";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { addDays, type LocalDate } from "@activen/domain";
import { ProgressSummary } from "./ProgressSummary.js";
import { ActivityLine } from "../pages/Activities.js";
import { Link } from "react-router";
import { groupOf } from "../lib/plan.js";
import type { PlanTarget } from "./target.js";
import { Segment } from "../ui/Segment.js";
import { WeeklyExplorer, type WeekActivities } from "./WeeklyExplorer.js";
import { useI18n } from "../i18n/I18nContext.js";
import { Empty } from "../ui/States.js";
import { sportLabel } from "./labels.js";
import { Icon } from "../ui/Icon.js";

const MIX_COLORS = ["var(--primary)", "var(--teal)", "#7A4FB0", "var(--accent)", "var(--muted)"];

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
/**
 * One sport of the activity mix: the name opens its activities (Activities page, or the coach's
 * analytics), the arrow lists that sport's activities of these 4 weeks right here.
 */
function MixRow({
  activityType,
  color,
  count,
  share,
  link,
  activities,
  from,
  to,
}: {
  activityType: string;
  color: string;
  count: number;
  share: number;
  link: { to: string; state: unknown } | undefined;
  activities: WeekActivities;
  from: string;
  to: string;
}) {
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const list = useQuery({
    queryKey: [...activities.key, "mix", from, to],
    queryFn: () => activities.load(from as LocalDate, to as LocalDate),
    enabled: open && Boolean(from && to),
  });
  const group = groupOf(activityType);
  const items = (list.data ?? [])
    .filter((a) => !a.deleted && groupOf(a.activityType) === group)
    .sort((a, b) => b.startTimeInSeconds - a.startTimeInSeconds);
  const sport = sportLabel(t, activityType);
  const body = (
    <>
      <span className="mix-dot" style={{ background: color }} />
      <span className="grow">{sport}</span>
      <span className="small muted num">
        {count} · {f.percent(share * 100)}
      </span>
    </>
  );
  return (
    <div className="mix-row">
      <div className="mix-row-head">
        {link ? (
          <Link
            className="list-item grow"
            to={link.to}
            state={link.state}
            aria-label={t("progress.mix.open", { sport })}
          >
            {body}
          </Link>
        ) : (
          <div className="list-item grow">{body}</div>
        )}
        <button
          type="button"
          className="icon-btn mix-toggle"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={t("progress.mix.list", { sport })}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="chevronDown" size={18} />
        </button>
      </div>
      <div id={listId} hidden={!open} className="mix-row-list">
        {open &&
          (list.isPending ? (
            <p className="small muted">{t("common.loading")}</p>
          ) : list.data === null ? (
            <p className="small muted">{t("progress.week.notShared")}</p>
          ) : items.length === 0 ? (
            <p className="small muted">{t("progress.week.none")}</p>
          ) : (
            <ul className="activity-lines">
              {items.map((a) => (
                <ActivityLine
                  key={a.id}
                  activity={a}
                  dayLabel={f.date(a.calendarDate, "weekday")}
                  shortDay={f.date(a.calendarDate, "weekdayShort")}
                  href={activities.href(a)}
                />
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}

/** Whether the activities can be read (the summary computes from them); same query as the summary. */
function useActivitiesShared(activities: WeekActivities, currentWeek: string | undefined): boolean {
  const from = currentWeek ? addDays(currentWeek as LocalDate, -7 * 103) : "";
  const query = useQuery({
    queryKey: [...activities.key, "summary", from],
    queryFn: () => activities.load(from as LocalDate, addDays(currentWeek as LocalDate, 6)),
    enabled: Boolean(currentWeek),
  });
  return query.data !== null;
}

/** Where a row of the activity mix leads: the activities of that sport. */
export type MixLink = (group: string) => { to: string; state: unknown };

/** Planned distance of this week's sessions; null when none has a distance. */
function usePlannedDistance(plan: PlanTarget | undefined, from = "", to = ""): number | null {
  const query = useQuery({
    queryKey: [...(plan?.key ?? []), "calendar", from, to],
    queryFn: () => (plan ? plan.calendar(from, to) : Promise.reject(new Error("no plan"))),
    enabled: Boolean(plan && from && to),
  });
  const planned = (query.data?.entries ?? [])
    .filter((e) => e.kind === "workout" && e.plannedDistanceInMeters)
    .reduce((sum, e) => sum + (e.plannedDistanceInMeters ?? 0), 0);
  return planned > 0 ? planned : null;
}

export function ProgressView({
  data,
  activities,
  plan,
  mixLink,
}: {
  data: ProgressDto;
  /** The week's activities for the week explorer (athlete's own, or the coach's view). */
  activities: WeekActivities;
  /** Whose plan: this week's planned distance is shown beside the done distance. */
  plan?: PlanTarget;
  mixLink?: MixLink;
}) {
  const { t, f } = useI18n();
  const k: Kpis = data.last4Weeks;
  const p: Kpis = data.previous4Weeks;
  const thisWeek = data.weeks.at(-1);
  const planned = usePlannedDistance(plan, thisWeek?.from, thisWeek?.to);
  const sharedActivities = useActivitiesShared(activities, thisWeek?.from);
  if (data.weeks.every((w) => w.activityCount === 0)) return <Empty>{t("progress.empty")}</Empty>;
  const totalMix = data.mix.reduce((s, m) => s + m.count, 0) || 1;
  return (
    <div className="stack-l">
      {thisWeek && <ProgressSummary activities={activities} currentWeek={thisWeek.from} />}
      {/* Without shared activities (a coach's view) the server's 4-week figures stand in. */}
      <section className="card" hidden={sharedActivities}>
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
              <span className="small num">
                <span className={planned === null ? "muted" : "seg-done"}>
                  {f.distance(thisWeek?.distanceInMeters ?? 0, 1)}
                </span>
                {planned !== null && (
                  <span className="seg-plan">
                    {" "}
                    / {t("progress.planned", { distance: f.distance(planned, 0) })}
                  </span>
                )}
              </span>
            </span>
          }
        >
          <WeeklyExplorer
            weeks={data.weeks}
            value={(w) => f.distanceValue(w.distanceInMeters)}
            format={(v) => f.number(v, v < 10 ? 1 : 0)}
            unit={f.distanceUnit}
            activities={activities}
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
          <WeeklyExplorer
            weeks={data.weeks}
            value={(w) => w.totalTrainingLoad}
            format={(v) => f.number(v, 0)}
            unit=""
            activities={activities}
            secondary={(w) =>
              w.distanceInMeters > 0
                ? f.distance(w.distanceInMeters, 0)
                : w.durationInSeconds > 0
                  ? f.duration(w.durationInSeconds)
                  : ""
            }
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
                <MixRow
                  key={m.activityType}
                  activityType={m.activityType}
                  color={MIX_COLORS[i % MIX_COLORS.length] ?? "var(--muted)"}
                  count={m.count}
                  share={m.count / totalMix}
                  link={mixLink?.(groupOf(m.activityType))}
                  activities={activities}
                  from={data.weeks.at(-4)?.from ?? data.weeks[0]?.from ?? ""}
                  to={thisWeek?.to ?? ""}
                />
              ))}
            </div>
          </Segment>
        )}
      </div>
    </div>
  );
}
