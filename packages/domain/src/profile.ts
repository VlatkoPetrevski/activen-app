import { isLocalDate } from "./dates.js";
import type { LocalDate, Vendor } from "./types.js";

/** The app's color scheme: follow the system, light, dark, or "sun" (high contrast outdoors). */
export const APPEARANCES = ["auto", "light", "dark", "sun"] as const;
export type Appearance = (typeof APPEARANCES)[number];

export const SEXES = ["female", "male", "other"] as const;
export type Sex = (typeof SEXES)[number];

/** Personal data the athlete enters in ActiveN (null: not entered). */
export interface PersonalProfile {
  givenName: string | null;
  familyName: string | null;
  sex: Sex | null;
  heightCm: number | null;
  weightKg: number | null;
}

/** What a connected app knows about the athlete (Polar user info, Garmin user profile…). */
export interface VendorProfile {
  vendor: Exclude<Vendor, "manual">;
  givenName: string | null;
  familyName: string | null;
  birthDate: LocalDate | null;
  sex: Sex | null;
  heightCm: number | null;
  weightKg: number | null;
  maxHeartRate: number | null;
  restingHeartRate: number | null;
}

/** A value and where it came from: entered here ("own") or from a connected app. */
export interface Sourced<T> {
  value: T | null;
  source: "own" | Exclude<Vendor, "manual"> | null;
}

/**
 * The value shown in the profile: the athlete's own when entered, otherwise the first connected
 * app (in source priority order) that has one. Vendor data only fills gaps, it never overwrites.
 */
export function pickSourced<T>(
  own: T | null,
  vendors: readonly VendorProfile[],
  priority: readonly Vendor[],
  get: (v: VendorProfile) => T | null,
): Sourced<T> {
  if (own !== null) return { value: own, source: "own" };
  const rank = (v: Vendor) => {
    const i = priority.indexOf(v);
    return i === -1 ? priority.length : i;
  };
  for (const v of [...vendors].sort((a, b) => rank(a.vendor) - rank(b.vendor))) {
    const value = get(v);
    if (value !== null) return { value, source: v.vendor };
  }
  return { value: null, source: null };
}

export const HEIGHT_RANGE_CM = [100, 250] as const;
export const WEIGHT_RANGE_KG = [30, 250] as const;
export const RESTING_HR_RANGE = [25, 120] as const;
export const LTHR_RANGE = [100, 230] as const;

/** Problems with personal data, as field names (empty: valid). */
export function personalProblems(
  p: Partial<PersonalProfile> & { birthDate?: string | null },
): string[] {
  const problems: string[] = [];
  const inRange = (v: number, [lo, hi]: readonly [number, number]) =>
    Number.isFinite(v) && v >= lo && v <= hi;
  if (p.heightCm != null && !inRange(p.heightCm, HEIGHT_RANGE_CM)) problems.push("heightCm");
  if (p.weightKg != null && !inRange(p.weightKg, WEIGHT_RANGE_KG)) problems.push("weightKg");
  if (p.sex != null && !SEXES.includes(p.sex)) problems.push("sex");
  for (const k of ["givenName", "familyName"] as const) {
    const v = p[k];
    if (v != null && (v.trim().length === 0 || v.length > 60)) problems.push(k);
  }
  if (p.birthDate != null) {
    const year = Number(p.birthDate.slice(0, 4));
    if (!isLocalDate(p.birthDate) || year < 1900 || p.birthDate > new Date().toISOString())
      problems.push("birthDate");
  }
  return problems;
}

/**
 * Garmin's "Zones › Based On": zone floors in beats per minute, or as % of max HR, of heart-rate
 * reserve (max − resting, Karvonen) or of lactate-threshold heart rate.
 */
export const ZONE_BASES = ["bpm", "max", "hrr", "lthr"] as const;
export type ZoneBasis = (typeof ZONE_BASES)[number];

/**
 * Default % at the start of zones 2–5. %Max HR is Garmin's published default (60/70/80/90).
 * Garmin uses the same numbers for %HRR. %LTHR: ActiveN default (85/90/95/100, zone 4 ends at
 * the threshold), editable like the others.
 */
export const DEFAULT_BASIS_PERCENTS: Readonly<
  Record<Exclude<ZoneBasis, "bpm">, readonly number[]>
> = Object.freeze({
  max: Object.freeze([60, 70, 80, 90]),
  hrr: Object.freeze([60, 70, 80, 90]),
  lthr: Object.freeze([85, 90, 95, 100]),
});

export interface ZoneAnchors {
  maxHeartRate: number | null;
  restingHeartRate: number | null;
  lthr: number | null;
}

/** Which anchors a basis needs (bpm needs none). */
export function anchorsNeeded(basis: ZoneBasis): (keyof ZoneAnchors)[] {
  switch (basis) {
    case "bpm":
      return [];
    case "max":
      return ["maxHeartRate"];
    case "hrr":
      return ["maxHeartRate", "restingHeartRate"];
    case "lthr":
      return ["lthr"];
  }
}

/** One % of the basis in beats per minute, rounded (null when an anchor is missing). */
export function percentToBpm(basis: ZoneBasis, pct: number, a: ZoneAnchors): number | null {
  switch (basis) {
    case "bpm":
      return Math.round(pct);
    case "max":
      return a.maxHeartRate === null ? null : Math.round((pct / 100) * a.maxHeartRate);
    case "hrr":
      return a.maxHeartRate === null || a.restingHeartRate === null
        ? null
        : Math.round(a.restingHeartRate + (pct / 100) * (a.maxHeartRate - a.restingHeartRate));
    case "lthr":
      return a.lthr === null ? null : Math.round((pct / 100) * a.lthr);
  }
}

/** A heart rate as % of the basis, one decimal (the inverse of percentToBpm). */
export function bpmToPercent(basis: ZoneBasis, bpm: number, a: ZoneAnchors): number | null {
  const round = (v: number) => Math.round(v * 10) / 10;
  switch (basis) {
    case "bpm":
      return bpm;
    case "max":
      return a.maxHeartRate ? round((bpm / a.maxHeartRate) * 100) : null;
    case "hrr":
      return a.maxHeartRate && a.restingHeartRate !== null && a.maxHeartRate > a.restingHeartRate
        ? round(((bpm - a.restingHeartRate) / (a.maxHeartRate - a.restingHeartRate)) * 100)
        : null;
    case "lthr":
      return a.lthr ? round((bpm / a.lthr) * 100) : null;
  }
}

/**
 * Lower bounds (bpm) of zones 2–5 from four values in the basis' unit; null when an anchor is
 * missing or the bounds do not rise strictly within 60–240 bpm.
 */
export function zoneFloorsFromBasis(
  basis: ZoneBasis,
  values: readonly number[],
  anchors: ZoneAnchors,
): number[] | null {
  if (values.length !== 4 || values.some((v) => !Number.isFinite(v))) return null;
  const bpm = values.map((v) => percentToBpm(basis, v, anchors));
  if (bpm.some((b) => b === null)) return null;
  const floors = bpm as number[];
  const ok = floors.every((b, i) => b >= 60 && b <= 240 && (i === 0 || b > (floors[i - 1] ?? 0)));
  return ok ? floors : null;
}
