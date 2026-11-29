import { parseWorkout, type StepTarget, type WorkoutStep } from "@activen/domain";
import { createFormatter, createTranslator } from "@activen/i18n";
import { describe, expect, it } from "vitest";
import {
  durationText,
  stepHrText,
  targetText,
  workoutSummary,
} from "../src/training/WorkoutSteps.js";

const tr = createTranslator("mk");
const t = tr.t as Parameters<typeof workoutSummary>[1];
const f = createFormatter(tr);
const us = createFormatter(createTranslator("en"), "imperial");

describe("workout text", () => {
  it("summarises a structure in one line", () => {
    const s = parseWorkout("14 km со 6 × 1000 м на 5K темпо, одмор 2 мин")!;
    expect(workoutSummary(f, t, s)).toBe(
      "Загревање 2 km · 6 × 1 km @ 5K темпо / 2:00 · Смирување 4,3 km",
    );
    expect(workoutSummary(f, t, parseWorkout("10 km лесно (Zone 2)")!)).toBe("10 km @ Z2");
  });

  it("formats durations and targets in the user's units", () => {
    expect(durationText(f, t, { type: "distance", meters: 400 })).toBe("400 m");
    expect(durationText(us, t, { type: "distance", meters: 1609.344 })).toBe("1 mi");
    expect(durationText(f, t, { type: "time", seconds: 90 })).toBe("1:30");
    expect(durationText(f, t, { type: "open" })).toBe("до копче");
    expect(targetText(f, t, { type: "pace", low: 235, high: 245 })).toBe("4:00 /km");
    expect(targetText(f, t, { type: "pace", low: 230, high: 260 })).toBe("3:50–4:20 /km");
    expect(targetText(us, t, { type: "pace", low: 235, high: 245 })).toBe("6:26 /mi");
    expect(targetText(f, t, { type: "none" })).toBe("");
  });

  it("gives a step the pulse of its zone from the athlete's zones", () => {
    const zones = [
      { name: "1", minBpm: null, maxBpm: 119, color: "#9E9E9E" },
      { name: "2", minBpm: 120, maxBpm: 139, color: "#2F80ED" },
      { name: "3", minBpm: 140, maxBpm: 157, color: "#27AE60" },
      { name: "4", minBpm: 158, maxBpm: 171, color: "#F2994A" },
      { name: "5", minBpm: 172, maxBpm: null, color: "#EB5757" },
    ];
    const step = (target: StepTarget): WorkoutStep => ({
      kind: "step",
      intensity: "active",
      duration: { type: "distance" as const, meters: 1000 },
      target,
    });
    expect(stepHrText(t, step({ type: "hr_zone", zone: 4 }), null, zones)).toBe(
      "Z4 · 158–171 уд/мин",
    );
    expect(stepHrText(t, step({ type: "hr_zone", zone: 5 }), null, zones)).toBe(
      "Z5 · над 172 уд/мин",
    );
    expect(stepHrText(t, step({ type: "label", text: "T pace" }), null, zones)).toBe(
      "Z4 · 158–171 уд/мин",
    );
    expect(stepHrText(t, step({ type: "hr_zone", zone: 2 }), null, [])).toBeNull();
  });
});
