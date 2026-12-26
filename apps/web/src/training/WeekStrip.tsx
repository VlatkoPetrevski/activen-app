import type { ActivityDto } from "@activen/contracts";
import type { LocalDate } from "@activen/domain";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useI18n } from "../i18n/I18nContext.js";
import { dayMark, type DayView } from "../lib/plan.js";
import { ActivityLine } from "../pages/Activities.js";
import { Dialog } from "../ui/Dialog.js";
import { Icon } from "../ui/Icon.js";

/** The day's activities: linked to the plan first, then extras. */
function activitiesOf(day: DayView): ActivityDto[] {
  const linked = day.entries.flatMap((e) => (e.activity ? [e.activity] : []));
  return [...linked, ...day.extras].filter((a) => !a.deleted);
}

/**
 * The week as seven marks. A day with activities opens them in a popup (short lines); an activity
 * opens its page, whose Back returns here with the popup open again.
 */
export function WeekStrip({ days, today }: { days: DayView[]; today: LocalDate }) {
  const { f, t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const back = (location.state as { day?: LocalDate } | null)?.day ?? null;
  const [openDay, setOpenDay] = useState<LocalDate | null>(
    back && days.some((d) => d.date === back) ? back : null,
  );
  const shown = days.find((d) => d.date === openDay);
  const close = () => {
    setOpenDay(null);
    if (back) void navigate(".", { replace: true, state: null });
  };
  const open = (a: ActivityDto, day: LocalDate) => {
    // Remember the open day on this entry, so Back from the activity reopens it.
    void navigate(".", { replace: true, state: { day } });
    void navigate(`/activities/${a.id}`);
  };
  return (
    <>
      <div className="week-strip" role="list">
        {days.map((day) => {
          const mark = dayMark(day);
          const statusLabel =
            mark === "done"
              ? t("plan.status.done")
              : mark === "missed"
                ? t("plan.status.missed")
                : mark === "planned"
                  ? t("plan.status.planned")
                  : mark === "rest"
                    ? t("plan.status.rest")
                    : mark === "extra"
                      ? t("plan.status.unplanned")
                      : "";
          const label = `${f.date(day.date, "long")}${statusLabel ? ` — ${statusLabel}` : ""}`;
          // Visible short day, then the full date and status for screen readers (no aria-label,
          // so the visible text stays part of the name: WCAG 2.5.3).
          const body = (
            <>
              <span>{f.date(day.date, "weekdayShort")}</span>
              <span className="sr-only">{label}</span>
              <span className={`day-mark ${mark}`}>
                {mark === "done" || mark === "extra" ? <Icon name="check" size={14} /> : null}
                {mark === "missed" ? <Icon name="close" size={14} /> : null}
              </span>
            </>
          );
          const cls = `day-cell${day.date === today ? " is-today" : ""}`;
          return (
            <div key={day.date} role="listitem" className="day-item">
              {activitiesOf(day).length > 0 ? (
                <button
                  type="button"
                  className={`${cls} day-open`}
                  aria-haspopup="dialog"
                  onClick={() => setOpenDay(day.date)}
                >
                  {body}
                </button>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </div>
          );
        })}
      </div>
      <Dialog open={Boolean(shown)} title={shown ? f.date(shown.date, "long") : ""} onClose={close}>
        {shown && (
          <ul className="activity-lines">
            {activitiesOf(shown).map((a) => (
              <ActivityLine
                key={a.id}
                activity={a}
                dayLabel={f.date(a.calendarDate, "weekday")}
                shortDay={f.date(a.calendarDate, "weekdayShort")}
                href={`/activities/${a.id}`}
                onOpen={() => open(a, shown.date)}
              />
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
