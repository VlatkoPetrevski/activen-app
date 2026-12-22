import { DEFAULT_ATHLETE_SETTINGS, type VendorProfile } from "@activen/domain";
import { describe, expect, it } from "vitest";
import { hrZonesView, lowerBoundsFromMax, manualZones } from "../src/zones.js";

describe("heart-rate zones view", () => {
  it("builds five colored zones from the starts of zones 2–5", () => {
    const zones = manualZones([120, 140, 158, 172]);
    expect(zones.map((z) => [z.minBpm, z.maxBpm])).toEqual([
      [null, 119],
      [120, 139],
      [140, 157],
      [158, 171],
      [172, null],
    ]);
    expect(zones.map((z) => z.color)).toEqual([
      "#9E9E9E",
      "#2F80ED",
      "#27AE60",
      "#F2994A",
      "#EB5757",
    ]);
    expect(lowerBoundsFromMax(190)).toEqual([114, 133, 152, 171]);
  });

  it("uses 220 − age without a max HR, and nothing without either", () => {
    const none = hrZonesView([], "2026-11-22", DEFAULT_ATHLETE_SETTINGS);
    expect(none).toMatchObject({ zones: [], maxHeartRate: null });
    const aged = hrZonesView([], "2026-11-22", {
      ...DEFAULT_ATHLETE_SETTINGS,
      birthDate: "1986-05-01",
    });
    expect(aged).toMatchObject({ origin: "garmin_default", maxHeartRate: 180, source: null });
    expect(aged.zones).toHaveLength(5);
  });
});

const polar: VendorProfile = {
  vendor: "polar",
  givenName: null,
  familyName: null,
  birthDate: "1990-06-01",
  sex: null,
  heightCm: null,
  weightKg: null,
  maxHeartRate: 188,
  restingHeartRate: 47,
};

describe("heart-rate zones view with a connected app", () => {
  it("takes max and resting HR from a connected app when none is entered", () => {
    const view = hrZonesView([], "2026-12-22", DEFAULT_ATHLETE_SETTINGS, [polar]);
    expect(view.anchors.maxHeartRate).toEqual({ value: 188, source: "polar" });
    expect(view.anchors.restingHeartRate).toEqual({ value: 47, source: "polar" });
    expect(view.anchors.lthr).toEqual({ value: null, source: null });
    expect(view.maxHeartRate).toBe(188);
    expect(view.origin).toBe("garmin_default");
    expect(view.zones.map((z) => z.minBpm)).toEqual([null, 113, 132, 150, 169]);
    expect(view.basis).toBe("max");
  });

  it("prefers entered values and estimates max HR from the app's birth date", () => {
    const settings = { ...DEFAULT_ATHLETE_SETTINGS, restingHeartRate: 52, lthr: 170 };
    const view = hrZonesView([], "2026-12-22", settings, [{ ...polar, maxHeartRate: null }]);
    expect(view.anchors.restingHeartRate).toEqual({ value: 52, source: "own" });
    expect(view.anchors.lthr).toEqual({ value: 170, source: "own" });
    expect(view.maxHeartRate).toBe(184); // 220 − 36
  });
});
