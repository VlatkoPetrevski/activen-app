import type { ActivityDto } from "@activen/contracts";
import type { LocalDate } from "@activen/domain";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { useI18n } from "../i18n/I18nContext.js";
import { relativeDay } from "../lib/dates.js";
import { ActivityLine, type ActivitiesArrival } from "../pages/Activities.js";
import { Icon } from "../ui/Icon.js";

/**
 * Under the week's circles: the week's activities, opened and closed in place. Each opens its
 * details (back returns here); "Filter" continues in Activities with this week chosen.
 */
export function WeekActivities({
  activities,
  week,
  today,
}: {
  activities: readonly ActivityDto[];
  week: { from: LocalDate; to: LocalDate };
  today: LocalDate;
}) {
  const { t, f } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const id = useId();
  const list = activities
    .filter((a) => !a.deleted && a.calendarDate <= today)
    .sort((a, b) => b.startTimeInSeconds - a.startTimeInSeconds);
  const range = { from: week.from, to: week.to < today ? week.to : today };
  const go = (openFilters: boolean) =>
    void navigate("/activities", { state: { range, openFilters } satisfies ActivitiesArrival });
  const label = (a: ActivityDto) => {
    const rel = relativeDay(a.calendarDate, today);
    return rel ? t(`common.${rel}`) : f.date(a.calendarDate, "long");
  };
  return (
    <div className="week-activities">
      <div className="row-between">
        <button
          type="button"
          className="btn btn-ghost btn-small week-activities-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
        >
          {t("today.weekActivities", { count: list.length })}
          <Icon name="chevronDown" size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => go(true)}>
          <Icon name="settings" size={16} /> {t("today.filter")}
        </button>
      </div>
      <div id={id} hidden={!open}>
        {list.length === 0 ? (
          <p className="small muted">{t("today.noActivities")}</p>
        ) : (
          <ul className="activity-lines" aria-label={t("today.weekActivitiesList")}>
            {list.map((a) => (
              <ActivityLine key={a.id} activity={a} dayLabel={label(a)} shortDay={label(a)} />
            ))}
          </ul>
        )}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => go(false)}>
          {t("today.openInActivities")} <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </div>
  );
}
