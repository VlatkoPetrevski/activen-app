import {
  estimatedMaxHeartRate,
  GARMIN_HR_ZONE_TEMPLATE,
  pickSourced,
  resolveHrZones,
  zonesFromLowerBounds,
  type AthleteSettings,
  type HrZone,
  type HrZoneProfile,
  type LocalDate,
  type VendorProfile,
} from "@activen/domain";
import type { HrZonesDto } from "./responses.js";

/**
 * The five zones by physiology, shown with every zone source. Names follow the usual
 * threshold model: Z2 ends at the aerobic threshold (AeT / VT1, ~LT1), Z4 sits around the
 * anaerobic threshold (AnT / VT2, ~LT2), Z5 is VO2max work.
 */
export const HR_ZONE_KEYS = ["recovery", "aerobic", "tempo", "threshold", "vo2max"] as const;
export type HrZoneKey = (typeof HR_ZONE_KEYS)[number];

/** Colors of zones 1–5 (gray, blue, green, orange, red, as on Garmin watches). */
export const HR_ZONE_COLORS = GARMIN_HR_ZONE_TEMPLATE.map((z) => z.color);

/** % of max HR at the start of zones 2–5 (Garmin default: 60, 70, 80, 90 %). */
export const DEFAULT_ZONE_PERCENTS = [0.6, 0.7, 0.8, 0.9] as const;

/** Lower bounds of zones 2–5 from a max heart rate, rounded to whole beats. */
export const lowerBoundsFromMax = (maxHeartRate: number): number[] =>
  DEFAULT_ZONE_PERCENTS.map((p) => Math.round(p * maxHeartRate));

/** The athlete's own five zones from the lower bounds of zones 2–5 (zone 1 open below). */
export function manualZones(lowerBounds: readonly number[]): HrZone[] {
  const first = Math.max(30, (lowerBounds[0] ?? 100) - 20);
  return zonesFromLowerBounds([first, ...lowerBounds], { colors: HR_ZONE_COLORS });
}

/** Full years between two dates (for 220 − age). */
function ageOn(birthDate: LocalDate, date: LocalDate): number {
  const [by, bm, bd] = birthDate.split("-").map(Number) as [number, number, number];
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** The heart rates zones are built from: entered here first, then a connected app. */
export function zoneAnchors(
  settings: AthleteSettings,
  vendors: readonly VendorProfile[] = [],
): HrZonesDto["anchors"] {
  const pick = (own: number | null, get: (v: VendorProfile) => number | null) =>
    pickSourced(own, vendors, settings.sourcePriority, get);
  return {
    maxHeartRate: pick(settings.maxHeartRate, (v) => v.maxHeartRate),
    restingHeartRate: pick(settings.restingHeartRate, (v) => v.restingHeartRate),
    lthr: pick(settings.lthr, () => null),
  };
}

/**
 * What the profile shows: the zones in use on `date`, their origin, the max HR used, and the
 * anchors and basis for own zones. A max HR or birth date from a connected app counts too.
 */
export function hrZonesView(
  profiles: readonly HrZoneProfile[],
  date: LocalDate,
  settings: AthleteSettings,
  vendors: readonly VendorProfile[] = [],
): HrZonesDto {
  const anchors = zoneAnchors(settings, vendors);
  const birthDate = pickSourced(
    settings.birthDate,
    vendors,
    settings.sourcePriority,
    (v) => v.birthDate,
  ).value;
  const effective = { ...settings, maxHeartRate: anchors.maxHeartRate.value, birthDate };
  const resolved = resolveHrZones(profiles, date, effective);
  const maxHeartRate =
    anchors.maxHeartRate.value ??
    (birthDate ? estimatedMaxHeartRate(ageOn(birthDate, date)) : null);
  const common = {
    maxHeartRate,
    anchors,
    basis: settings.zoneBasis,
    values: settings.zoneValues ? [...settings.zoneValues] : null,
  };
  if (!resolved)
    return { zones: [], origin: "garmin_default", source: null, fellBack: false, ...common };
  return {
    zones: resolved.zones,
    origin: resolved.origin,
    source: resolved.profile?.source ?? null,
    fellBack: resolved.fellBack,
    ...common,
  };
}
