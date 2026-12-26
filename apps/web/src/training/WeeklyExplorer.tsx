import type { ActivityDto } from "@activen/contracts";
import { addDays, monthKey, weekStart, type LocalDate, type PeriodSummary } from "@activen/domain";
import { useQuery } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { Icon } from "../ui/Icon.js";
import { ActivityLine } from "../pages/Activities.js";

/** How many weeks the bars show, ending at the chosen week. */
const WINDOW = 5;

export interface WeekActivities {
  /** The week's activities (the athlete's own, or what the coach may see); null: not shared. */
  load(from: LocalDate, to: LocalDate): Promise<ActivityDto[] | null>;
  /** Where one activity opens. */
  href(activity: ActivityDto): string;
  /** Cache key prefix (athlete or coach view). */
  key: readonly unknown[];
}

/** "16–22.11", or "30.11–6.12" across months. */
export function weekRange(from: LocalDate, to: LocalDate): string {
  const d = (x: LocalDate) => Number(x.slice(8));
  const m = (x: LocalDate) => Number(x.slice(5, 7));
  return m(from) === m(to)
    ? `${d(from)}–${d(to)}.${m(to)}`
    : `${d(from)}.${m(from)}–${d(to)}.${m(to)}`;
}

/**
 * A week at a glance (comment of 29.11.2026): bars for five weeks on the left, a month calendar
 * on the right. Choosing a week in the calendar shows the five weeks that end with it; choosing a
 * bar opens that week: its totals and every activity, each opening its details.
 */
export function WeeklyExplorer({
  weeks,
  value,
  format,
  unit,
  activities,
  secondary,
}: {
  /** Oldest first, one per week (Monday–Sunday). */
  weeks: PeriodSummary[];
  value(week: PeriodSummary): number;
  format(v: number): string;
  unit: string;
  activities: WeekActivities;
  /** A second, quieter figure under each bar's value (load bars: km, or hours without distance). */
  secondary?: (week: PeriodSummary) => string;
}) {
  const { t, f } = useI18n();
  const id = useId();
  const last = weeks.length - 1;
  const [selected, setSelected] = useState(last);
  const [open, setOpen] = useState<number | null>(last);
  const [month, setMonth] = useState(() => monthKey(weeks[last]?.to ?? weeks[last]?.from ?? ""));
  // A day picked in the calendar: the week's details show only that day.
  const [day, setDay] = useState<LocalDate | null>(null);

  // The calendar marks the days with activities (nothing when the athlete doesn't share them).
  const gridFrom = weekStart(`${month}-01` as LocalDate);
  const gridTo = addDays(gridFrom, 7 * 6 - 1);
  const monthList = useQuery({
    queryKey: [...activities.key, "month", gridFrom],
    queryFn: () => activities.load(gridFrom, gridTo),
    enabled: Boolean(month),
  });
  const byDay = useMemo(() => {
    const m = new Map<LocalDate, ActivityDto[]>();
    for (const a of monthList.data ?? []) {
      if (a.deleted) continue;
      m.set(a.calendarDate, [...(m.get(a.calendarDate) ?? []), a]);
    }
    return m;
  }, [monthList.data]);

  const byStart = useMemo(() => new Map(weeks.map((w, i) => [w.from, i])), [weeks]);
  const first = Math.max(0, Math.min(selected - (WINDOW - 1), weeks.length - WINDOW));
  const shown = weeks.slice(first, first + WINDOW);
  const max = Math.max(...shown.map(value), 1);

  const choose = (i: number) => {
    setSelected(i);
    setOpen(i);
    setDay(null);
    const w = weeks[i];
    if (w) setMonth(monthKey(w.to));
  };

  return (
    <div className="wx">
      <div className="wx-grid">
        <div className="wx-bars-wrap">
          <div className="wx-bars" role="group" aria-label={t("progress.week.bars")}>
            {shown.map((w, k) => {
              const i = first + k;
              const v = value(w);
              return (
                <button
                  key={w.from}
                  type="button"
                  className={`wx-bar${i === open ? " open" : ""}${i === last ? " current" : ""}`}
                  aria-pressed={i === open}
                  onClick={() => {
                    setDay(null);
                    setOpen(i === open ? null : i);
                    // The calendar follows the bar: that week selected, its month shown.
                    if (i !== open) setMonth(monthKey(w.to));
                  }}
                >
                  {/* The name is the visible text (WCAG 2.5.3): "Week 23–29.11: 49 km". */}
                  <span className="wx-range">
                    <span className="sr-only">{t("progress.week.word")} </span>
                    {/* On a narrow card the range breaks after its start: "30.11 / –6.12". */}
                    {weekRange(w.from, w.to)
                      .split("–")
                      .map((part, k) => (
                        <span key={k} className="wx-range-part">
                          {k > 0 ? `–${part}` : part}
                        </span>
                      ))}
                  </span>
                  <span className="sr-only">: </span>
                  <span className="wx-value num">
                    {format(v)}
                    {unit && <span className="sr-only"> {unit}</span>}
                  </span>
                  {secondary && (
                    <span className="wx-secondary num">
                      <span className="sr-only">, </span>
                      {secondary(w)}
                    </span>
                  )}
                  <span className="wx-track" aria-hidden="true">
                    <span
                      className="wx-fill"
                      style={{ height: v > 0 ? `${(v / max) * 100}%` : "2px" }}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <MonthWeeks
          month={month}
          setMonth={setMonth}
          minMonth={monthKey(weeks[0]?.from ?? "")}
          maxMonth={monthKey(weeks[last]?.to ?? "")}
          isAvailable={(start) => byStart.has(start)}
          isShown={(start) => {
            const i = byStart.get(start);
            return i !== undefined && i >= first && i < first + WINDOW;
          }}
          isSelected={(start) => byStart.get(start) === (open ?? selected)}
          total={(start) => {
            const i = byStart.get(start);
            const w = i === undefined ? undefined : weeks[i];
            return w ? format(value(w)) : "";
          }}
          onPick={(start) => {
            const i = byStart.get(start);
            if (i !== undefined) choose(i);
          }}
          byDay={byDay}
          onDay={(d) => {
            const i = byStart.get(weekStart(d));
            if (i === undefined) return;
            choose(i);
            setDay(d);
          }}
          labelId={`${id}-month`}
          t={t}
          f={f}
        />
      </div>
      <p className="tiny muted wx-hint">{t("progress.week.hint")}</p>
      {open !== null && weeks[open] && (
        <WeekDetails
          week={weeks[open]}
          activities={activities}
          day={day}
          onAllWeek={() => setDay(null)}
          onClose={() => {
            setDay(null);
            setOpen(null);
          }}
          f={f}
        />
      )}
    </div>
  );
}

function MonthWeeks({
  month,
  setMonth,
  minMonth,
  maxMonth,
  isAvailable,
  isShown,
  isSelected,
  total,
  onPick,
  byDay,
  onDay,
  labelId,
  t,
  f,
}: {
  month: string;
  setMonth(m: string): void;
  minMonth: string;
  maxMonth: string;
  isAvailable(start: LocalDate): boolean;
  isShown(start: LocalDate): boolean;
  isSelected(start: LocalDate): boolean;
  total(start: LocalDate): string;
  onPick(start: LocalDate): void;
  /** Activities by day: those days are marked and open that day. */
  byDay: Map<LocalDate, ActivityDto[]>;
  onDay(day: LocalDate): void;
  labelId: string;
  t: ReturnType<typeof useI18n>["t"];
  f: ReturnType<typeof useI18n>["f"];
}) {
  const firstDay = `${month}-01` as LocalDate;
  const shift = (n: number) => {
    const d = new Date(`${firstDay}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 7);
  };
  // The app's formatter (it has its own Macedonian names where the browser has none).
  const raw = f.date(firstDay, "monthYear");
  const title = raw.charAt(0).toLocaleUpperCase() + raw.slice(1);
  const dayNames = Array.from({ length: 7 }, (_, i) =>
    f.date(addDays("2024-01-01" as LocalDate, i), "weekdayShort").slice(0, 2),
  );
  const rows: LocalDate[] = [];
  for (let s = weekStart(firstDay); monthKey(s) <= month; s = addDays(s, 7)) {
    if (monthKey(addDays(s, 6)) < month) continue;
    rows.push(s);
  }
  return (
    <div className="wx-cal" role="group" aria-labelledby={labelId}>
      <div className="wx-cal-head">
        <button
          type="button"
          className="icon-btn"
          aria-label={t("progress.week.prevMonth")}
          disabled={shift(-1) < minMonth}
          onClick={() => setMonth(shift(-1))}
        >
          <Icon name="chevronLeft" size={18} />
        </button>
        <strong id={labelId}>{title}</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("progress.week.nextMonth")}
          disabled={shift(1) > maxMonth}
          onClick={() => setMonth(shift(1))}
        >
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
      <div className="wx-cal-days" aria-hidden="true">
        {dayNames.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
        <span />
      </div>
      <ul className="wx-cal-weeks">
        {rows.map((start) => {
          const end = addDays(start, 6);
          const ok = isAvailable(start);
          return (
            <li
              key={start}
              className={`wx-week${isShown(start) ? " shown" : ""}${isSelected(start) ? " selected" : ""}${ok ? "" : " off"}`}
            >
              {/* The days are drawn only; one button over the row names the week. */}
              <button
                type="button"
                className="wx-week-hit"
                disabled={!ok}
                aria-pressed={isSelected(start)}
                aria-label={
                  ok
                    ? t("progress.week.pick", { range: weekRange(start, end), value: total(start) })
                    : t("progress.week.title", { range: weekRange(start, end) })
                }
                onClick={() => onPick(start)}
              />
              {Array.from({ length: 7 }, (_, i) => {
                const d = addDays(start, i);
                const done = ok ? byDay.get(d) : undefined;
                const cls = monthKey(d) === month ? "" : "out";
                return done ? (
                  <button
                    key={d}
                    type="button"
                    className={`wx-day has ${cls}`}
                    aria-label={t("progress.week.day", {
                      day: f.date(d, "weekday"),
                      date: `${Number(d.slice(8))}.${Number(d.slice(5, 7))}`,
                      count: done.length,
                    })}
                    onClick={() => onDay(d)}
                  >
                    {Number(d.slice(8))}
                  </button>
                ) : (
                  <span key={d} className={cls} aria-hidden="true">
                    {Number(d.slice(8))}
                  </span>
                );
              })}
              <span className="wx-week-total num" aria-hidden="true">
                {ok ? total(start) : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WeekDetails({
  week,
  activities,
  day,
  onAllWeek,
  onClose,
  f,
}: {
  week: PeriodSummary;
  activities: WeekActivities;
  /** Only this day's activities (picked in the calendar). */
  day: LocalDate | null;
  onAllWeek(): void;
  onClose(): void;
  f: ReturnType<typeof useI18n>["f"];
}) {
  const { t } = useI18n();
  const id = useId();
  const list = useQuery({
    queryKey: [...activities.key, "week", week.from],
    queryFn: () => activities.load(week.from, week.to),
  });
  const items = (list.data ?? [])
    .filter((a) => !a.deleted && (!day || a.calendarDate === day))
    .sort((a, b) => b.startTimeInSeconds - a.startTimeInSeconds);
  return (
    <section className="wx-week-details" aria-labelledby={id}>
      <div className="row-between">
        <h3 id={id}>{t("progress.week.title", { range: weekRange(week.from, week.to) })}</h3>
        <button
          type="button"
          className="close-btn"
          aria-label={t("common.close")}
          onClick={onClose}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      <dl className="wx-totals">
        <div>
          <dt>{t("progress.week.count")}</dt>
          <dd className="num">{week.activityCount}</dd>
        </div>
        <div>
          <dt>{t("progress.kpi.distance")}</dt>
          <dd className="num">{f.distance(week.distanceInMeters, 1)}</dd>
        </div>
        <div>
          <dt>{t("progress.kpi.time")}</dt>
          <dd className="num">{f.duration(week.durationInSeconds)}</dd>
        </div>
        <div>
          <dt>{t("progress.weeklyLoad")}</dt>
          <dd className="num">{f.number(week.totalTrainingLoad, 0)}</dd>
        </div>
      </dl>
      {day && (
        <div className="row wx-day-filter">
          <strong>
            {f.date(day, "weekday")}, {`${Number(day.slice(8))}.${Number(day.slice(5, 7))}`}
          </strong>
          <button type="button" className="btn btn-ghost btn-small" onClick={onAllWeek}>
            {t("progress.week.all")}
          </button>
        </div>
      )}
      {list.isPending ? (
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
      )}
    </section>
  );
}
