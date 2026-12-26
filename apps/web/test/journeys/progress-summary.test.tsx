import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { metricOf, totalsOf, weeksIn } from "../../src/training/ProgressSummary.js";
import { asAthlete, nav, start } from "../support/app.js";

/** Progress › summary: sport, metric and period like Strava; a week's bar lists its activities. */
describe("progress summary", () => {
  it("counts weeks of a period and totals activities", () => {
    expect(weeksIn("4w", "2026-12-21")).toBe(4);
    expect(weeksIn("52w", "2026-12-21")).toBe(52);
    expect(weeksIn("ytd", "2026-01-05")).toBe(1);
    expect(weeksIn("ytd", "2026-12-21")).toBe(51);
    const a = {
      distanceInMeters: 10_000,
      durationInSeconds: 3600,
      totalElevationGainInMeters: 50,
      trainingLoad: 80,
      averageHeartRateInBeatsPerMinute: 150,
    };
    const b = {
      ...a,
      distanceInMeters: null,
      averageHeartRateInBeatsPerMinute: null,
      trainingLoad: null,
    };
    const t = totalsOf([a, b] as never);
    expect(t).toMatchObject({ count: 2, distance: 10_000, time: 7200, elevation: 100, load: 80 });
    expect(t.hr).toBe(150);
    expect(t.longest).toBe(10_000);
    expect(metricOf(t, "time")).toBe(7200);
    expect(metricOf(t, "count")).toBe(2);
    expect(metricOf(t, "elevation")).toBe(100);
    expect(metricOf(t, "load")).toBe(80);
    expect(totalsOf([]).hr).toBeNull();
  });

  it("switches sport, metric and period; a bar opens that week's activities", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Напредок");
    const card = await screen.findByRole("region", { name: "Прогрес" });
    const sports = within(card).getByRole("group", { name: "Спорт" });
    // The most used sport is chosen first.
    expect(await within(sports).findByRole("button", { name: "Трчање" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const periods = within(card).getByRole("group", { name: "Период" });
    await user.click(within(periods).getByRole("button", { name: "3М" }));
    const bars = within(card).getByRole("group", { name: "12 недели" });
    expect(within(bars).getAllByRole("button")).toHaveLength(12);

    // Strength has no distance: time is its measure.
    await user.click(within(sports).getByRole("button", { name: "Теретана и сила" }));
    const metrics = within(card).getByRole("group", { name: "Метрика" });
    expect(within(metrics).queryByRole("button", { name: "Растојание" })).toBeNull();
    expect(within(metrics).getByRole("button", { name: "Време" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(within(sports).getByRole("button", { name: "Сите спортови" }));
    await user.click(within(metrics).getByRole("button", { name: "Активности" }));
    const weekBars = within(within(card).getByRole("group", { name: "12 недели" })).getAllByRole(
      "button",
    );
    await user.click(weekBars.at(-2)!);
    const week = await within(card).findByRole("region", { name: /^Недела .* · Сите спортови$/ });
    const links = within(week).getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute("href", expect.stringMatching(/^\/activities\//));
    await user.click(within(week).getByRole("button", { name: "Затвори" }));
    expect(within(card).queryByRole("region", { name: /^Недела / })).toBeNull();
  });
});
