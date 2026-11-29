import type { ActivityDto } from "@activen/contracts";
import { describe, expect, it } from "vitest";
import { canAddToCompare, compareColumns, MAX_COMPARE } from "../src/lib/compare.js";

const act = (id: string, over: Partial<ActivityDto> = {}): ActivityDto =>
  ({
    id,
    athleteId: "a",
    source: { vendor: "garmin", id },
    activityName: id,
    activityType: "RUNNING",
    calendarDate: "2026-11-20",
    startTimeInSeconds: 1,
    startTimeOffsetInSeconds: 0,
    distanceInMeters: 10_000,
    durationInSeconds: 3000,
    movingDurationInSeconds: null,
    totalElevationGainInMeters: null,
    trainingLoad: null,
    averageHeartRateInBeatsPerMinute: 150,
    maxHeartRateInBeatsPerMinute: null,
    averagePowerInWatts: null,
    activeKilocalories: null,
    gearName: null,
    isRace: false,
    deleted: false,
    feedback: null,
    ...over,
  }) as ActivityDto;

describe("comparing activities", () => {
  it("allows up to five of the same kind", () => {
    const runs = [act("1"), act("2"), act("3"), act("4"), act("5")];
    expect(canAddToCompare([], act("x", { activityType: "CYCLING" }))).toBe(true);
    expect(canAddToCompare(runs.slice(0, 2), act("t", { activityType: "TRAIL_RUNNING" }))).toBe(
      true,
    );
    expect(canAddToCompare(runs.slice(0, 2), act("b", { activityType: "CYCLING" }))).toBe(false);
    expect(canAddToCompare(runs, act("6"))).toBe(false);
    expect(MAX_COMPARE).toBe(5);
  });

  it("builds the matrix: pace for runs, the best marked, empty columns left out", () => {
    const cols = compareColumns([
      act("slow", { durationInSeconds: 3300, feedback: { perceivedEffort: 4 } as never }),
      act("fast", { durationInSeconds: 2700, movingDurationInSeconds: 2650 }),
    ]);
    const keys = cols.map((c) => c.key);
    expect(keys).toEqual(["date", "distance", "time", "pace", "avgHr", "rpe"]);
    const pace = cols.find((c) => c.key === "pace")!;
    expect(pace.values).toEqual([330, 265]);
    expect(pace.best).toBe(1);
    // Equal distances: the first is "best" only by order, but both are known.
    expect(cols.find((c) => c.key === "rpe")!.best).toBeNull();
  });

  it("uses speed for rides", () => {
    const cols = compareColumns([
      act("a", { activityType: "CYCLING", distanceInMeters: 36_000, durationInSeconds: 3600 }),
      act("b", { activityType: "CYCLING", distanceInMeters: 30_000, durationInSeconds: 3600 }),
    ]);
    expect(cols.map((c) => c.key)).toContain("speed");
    expect(cols.map((c) => c.key)).not.toContain("pace");
    expect(cols.find((c) => c.key === "speed")!.best).toBe(0);
  });
});
