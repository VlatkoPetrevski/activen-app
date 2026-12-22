import { describe, expect, it } from "vitest";
import {
  bpmToPercent,
  DEFAULT_BASIS_PERCENTS,
  percentToBpm,
  personalProblems,
  pickSourced,
  zoneFloorsFromBasis,
  type VendorProfile,
} from "../src/index.js";

const vendor = (v: VendorProfile["vendor"], weightKg: number | null): VendorProfile => ({
  vendor: v,
  givenName: null,
  familyName: null,
  birthDate: null,
  sex: null,
  heightCm: null,
  weightKg,
  maxHeartRate: null,
  restingHeartRate: null,
});

describe("pickSourced", () => {
  it("prefers the athlete's own value", () => {
    expect(pickSourced(70, [vendor("polar", 72)], ["polar"], (v) => v.weightKg)).toEqual({
      value: 70,
      source: "own",
    });
  });
  it("falls back to apps in source priority order, skipping empty ones", () => {
    const vendors = [vendor("polar", 72), vendor("garmin", null), vendor("strava", 74)];
    expect(pickSourced(null, vendors, ["garmin", "strava", "polar"], (v) => v.weightKg)).toEqual({
      value: 74,
      source: "strava",
    });
    expect(pickSourced(null, [], ["garmin"], (v) => v.weightKg)).toEqual({
      value: null,
      source: null,
    });
  });
});

describe("personalProblems", () => {
  it("accepts plausible data and flags the rest", () => {
    expect(
      personalProblems({ heightCm: 180, weightKg: 75, sex: "male", birthDate: "1980-01-01" }),
    ).toEqual([]);
    expect(
      personalProblems({ heightCm: 50, weightKg: 300, givenName: " ", birthDate: "2999-01-01" }),
    ).toEqual(["heightCm", "weightKg", "givenName", "birthDate"]);
  });
});

describe("Garmin zone bases", () => {
  const anchors = { maxHeartRate: 190, restingHeartRate: 50, lthr: 170 };
  it("converts % of max HR, of heart-rate reserve (Karvonen) and of LTHR to bpm", () => {
    expect(percentToBpm("max", 80, anchors)).toBe(152);
    expect(percentToBpm("hrr", 80, anchors)).toBe(162); // 50 + 0.8 × 140
    expect(percentToBpm("lthr", 95, anchors)).toBe(162);
    expect(percentToBpm("bpm", 150.4, anchors)).toBe(150);
    expect(percentToBpm("hrr", 80, { ...anchors, restingHeartRate: null })).toBeNull();
  });
  it("converts back to % with one decimal", () => {
    expect(bpmToPercent("max", 152, anchors)).toBe(80);
    expect(bpmToPercent("hrr", 162, anchors)).toBe(80);
    expect(bpmToPercent("lthr", 100, { ...anchors, lthr: null })).toBeNull();
  });
  it("builds zone floors from the defaults and rejects non-rising ones", () => {
    expect(zoneFloorsFromBasis("max", DEFAULT_BASIS_PERCENTS.max, anchors)).toEqual([
      114, 133, 152, 171,
    ]);
    expect(zoneFloorsFromBasis("lthr", DEFAULT_BASIS_PERCENTS.lthr, anchors)).toEqual([
      145, 153, 162, 170,
    ]);
    expect(zoneFloorsFromBasis("bpm", [120, 130, 125, 170], anchors)).toBeNull();
    expect(zoneFloorsFromBasis("max", [60, 70, 80], anchors)).toBeNull();
    expect(zoneFloorsFromBasis("lthr", [85, 90, 95, 100], { ...anchors, lthr: null })).toBeNull();
  });
});
