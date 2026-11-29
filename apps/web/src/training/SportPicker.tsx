import type { ActivityType } from "@activen/domain";
import { useId, useState } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { useIsMobile } from "../lib/useIsMobile.js";
import { Icon } from "../ui/Icon.js";
import { PLAN_SPORTS, sportLabel } from "./labels.js";

const RECENT_KEY = "activen.recentSports";
/** Before anything was planned on this device: the three most planned sports. */
const STARTERS: ActivityType[] = ["RUNNING", "CYCLING", "STRENGTH_TRAINING"];
/** How many sports fit in the row next to "All sports": two on a phone, three wider. */
const SHOWN = { phone: 2, wide: 3 };

function recentSports(): ActivityType[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(list)
      ? list.filter((s): s is ActivityType => PLAN_SPORTS.includes(s as ActivityType))
      : [];
  } catch {
    return [];
  }
}

/** The sport of a saved session moves to the front next time (most recent first). */
export function rememberSport(sport: ActivityType | null) {
  if (!sport || !PLAN_SPORTS.includes(sport)) return;
  try {
    const next = [sport, ...recentSports().filter((s) => s !== sport)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable (private mode): the order simply stays the default.
  }
}

/**
 * Sport for a planned session in one row: the chosen sport first, then the ones planned most
 * recently. "All sports" opens the rest below and closes again after a choice.
 */
export function SportPicker({
  value,
  onChange,
  labelId,
}: {
  value: ActivityType | "";
  onChange(sport: ActivityType | ""): void;
  labelId: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [recent] = useState(recentSports);
  const moreId = useId();
  const shown = useIsMobile() ? SHOWN.phone : SHOWN.wide;
  const front: (ActivityType | "")[] = [
    ...new Set<ActivityType | "">([value, ...recent, ...STARTERS]),
  ].slice(0, shown);
  const all: (ActivityType | "")[] = [...PLAN_SPORTS, ""];
  const rest = all.filter((s) => !front.includes(s));
  const chip = (sp: ActivityType | "") => (
    <button
      key={sp || "any"}
      type="button"
      className="chip chip-button"
      aria-pressed={value === sp}
      onClick={() => {
        onChange(sp);
        setOpen(false);
      }}
    >
      {sp ? sportLabel(t, sp) : t("plan.field.anySport")}
    </button>
  );
  return (
    <div className="sport-picker">
      <div className="sport-row" role="group" aria-labelledby={labelId}>
        {front.map(chip)}
        <button
          type="button"
          className="chip chip-button sport-more"
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => setOpen((o) => !o)}
        >
          {t(open ? "plan.sports.less" : "plan.sports.more")}
          <Icon name="chevronDown" size={14} />
        </button>
      </div>
      <div
        id={moreId}
        className="chips sport-rest"
        role="group"
        aria-label={t("plan.sports.others")}
        hidden={!open}
      >
        {rest.map(chip)}
      </div>
    </div>
  );
}
