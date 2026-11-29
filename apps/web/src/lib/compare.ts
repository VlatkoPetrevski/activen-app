import type { ActivityDto } from "@activen/contracts";
import { activityGroup, isActivityType, type ActivityGroup } from "@activen/domain";
import { readsPace } from "../training/labels.js";

/** At most this many activities side by side: a phone held sideways still shows them all. */
export const MAX_COMPARE = 5;

export type CompareKey =
  | "date"
  | "distance"
  | "time"
  | "pace"
  | "speed"
  | "avgHr"
  | "maxHr"
  | "rpe"
  | "elevation"
  | "power"
  | "load"
  | "calories";

/** Which way is better for a column (null: no "best", e.g. the date). */
const BETTER: Record<CompareKey, "low" | "high" | null> = {
  date: null,
  distance: "high",
  time: null,
  pace: "low",
  speed: "high",
  avgHr: null,
  maxHr: null,
  rpe: null,
  elevation: "high",
  power: "high",
  load: null,
  calories: null,
};

export interface CompareColumn {
  key: CompareKey;
  /** One value per activity, in the order given; null when the activity has none. */
  values: (number | null)[];
  /** The row with the best value, when the column has a better direction and ≥ 2 values. */
  best: number | null;
}

export const compareGroup = (a: Pick<ActivityDto, "activityType">): ActivityGroup | "other" =>
  isActivityType(a.activityType) ? activityGroup(a.activityType) : "other";

/** Only activities of the same nature compare (runs with runs, rides with rides). */
export function canAddToCompare(
  chosen: readonly Pick<ActivityDto, "activityType">[],
  next: Pick<ActivityDto, "activityType">,
): boolean {
  if (chosen.length >= MAX_COMPARE) return false;
  const first = chosen[0];
  return !first || compareGroup(first) === compareGroup(next);
}

/**
 * The matrix: one column per parameter that at least one activity has, the activities as rows.
 * Pace for foot sports (seconds per km), speed for the others (m/s). Time is moving time when
 * known. Values are raw numbers; the page formats them in the user's units.
 */
export function compareColumns(list: readonly ActivityDto[]): CompareColumn[] {
  const foot = list.every((a) => readsPace(a.activityType));
  const time = (a: ActivityDto) => a.movingDurationInSeconds ?? a.durationInSeconds;
  const per: Record<CompareKey, (a: ActivityDto) => number | null> = {
    date: (a) => a.startTimeInSeconds,
    distance: (a) => a.distanceInMeters,
    time: (a) => time(a) || null,
    pace: (a) =>
      foot && a.distanceInMeters && a.distanceInMeters > 500
        ? time(a) / (a.distanceInMeters / 1000)
        : null,
    speed: (a) => (!foot && a.distanceInMeters && time(a) ? a.distanceInMeters / time(a) : null),
    avgHr: (a) => a.averageHeartRateInBeatsPerMinute,
    maxHr: (a) => a.maxHeartRateInBeatsPerMinute,
    rpe: (a) => a.feedback?.perceivedEffort ?? null,
    elevation: (a) => a.totalElevationGainInMeters,
    power: (a) => a.averagePowerInWatts,
    load: (a) => a.trainingLoad,
    calories: (a) => a.activeKilocalories,
  };
  return (Object.keys(per) as CompareKey[])
    .map((key) => {
      const values = list.map(per[key]);
      const known = values.flatMap((v, i) => (v === null ? [] : [[v, i] as const]));
      const dir = BETTER[key];
      const best =
        dir && known.length >= 2
          ? known.reduce((b, c) => ((dir === "low" ? c[0] < b[0] : c[0] > b[0]) ? c : b))[1]
          : null;
      return { key, values, best };
    })
    .filter((c) => c.key === "date" || c.values.some((v) => v !== null));
}
