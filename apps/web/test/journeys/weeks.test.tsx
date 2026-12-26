import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { weekRange } from "../../src/training/WeeklyExplorer.js";
import { asAthlete, asCoach, nav, start } from "../support/app.js";

/** Progress › weekly distance / load: five weeks of bars, a month calendar, a week's activities. */
describe("week explorer", () => {
  it("formats a week as a short range", () => {
    expect(weekRange("2026-11-23", "2026-11-29")).toBe("23–29.11");
    expect(weekRange("2026-11-30", "2026-12-06")).toBe("30.11–6.12");
  });

  it("shows five weeks, opens the current one, picks another in the calendar and opens a bar", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Напредок");
    await user.click(await screen.findByRole("button", { name: /^Неделно растојание \(km\)/ }));
    const region = screen.getByRole("region", { name: "Неделно растојание (km)" });

    const bars = within(within(region).getByRole("group", { name: "Пет недели" })).getAllByRole(
      "button",
    );
    expect(bars).toHaveLength(5);
    // The current week is open, with its totals and its activities.
    const open = bars.at(-1)!;
    expect(open).toHaveAttribute("aria-pressed", "true");
    // Named from its visible text plus hidden words (WCAG 2.5.3). jsdom joins the hidden parts
    // without spaces; Chrome reads "Недела 23–29.11 : 49 km" (checked in tools/qa).
    expect(open).toHaveAccessibleName(/^Недела\s*\d+–\d+\.\d+\s*:\s*[\d,]+\s*km$/);
    const details = await within(region).findByRole("region", { name: /^Недела / });
    expect(within(details).getByText("Активности")).toBeInTheDocument();
    const links = await within(details).findAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute("href", expect.stringMatching(/^\/activities\//));

    // Previous month in the calendar, then a week there: the bars end with that week.
    await user.click(within(region).getByRole("button", { name: "Претходен месец" }));
    const weeks = within(region)
      .getAllByRole("button", { name: /^Недела .* \(/ })
      .filter((b) => !b.hasAttribute("disabled"));
    const pick = weeks[1]!;
    const range = /^Недела (\S+)/.exec(pick.getAttribute("aria-label") ?? "")![1]!;
    await user.click(pick);
    expect(pick).toHaveAttribute("aria-pressed", "true");
    const now = within(within(region).getByRole("group", { name: "Пет недели" })).getAllByRole(
      "button",
    );
    expect(now.at(-1)).toHaveAccessibleName(new RegExp(`^Недела\\s*${range}\\s*:`));
    expect(
      await within(region).findByRole("heading", { name: `Недела ${range}` }),
    ).toBeInTheDocument();

    // A bar opens and closes its week; the calendar selects that week.
    await user.click(now[0]!);
    expect(now[0]).toHaveAttribute("aria-pressed", "true");
    const barRange = /^Недела\s*(\S+?)\s*:/.exec(now[0]!.textContent ?? "")?.[1];
    expect(barRange).toBeTruthy();
    const row = within(region)
      .getAllByRole("button", { name: new RegExp(`^Недела ${barRange} \\(`) })[0]!
      .closest("li")!;
    expect(row).toHaveClass("selected");
    await user.click(now[0]!);
    expect(within(region).queryByRole("region", { name: /^Недела / })).not.toBeInTheDocument();
  });

  it("the coach sees the athlete's week with links to the coach's activity view", async () => {
    const { user } = start();
    await asCoach(user);
    await user.click((await screen.findAllByRole("link", { name: /Влатко Петревски/ }))[0]!);
    // Desktop layout: progress sits beside the plan (on a phone it is the "Напредок" tab).
    await user.click(await screen.findByRole("button", { name: /^Неделно растојание \(km\)/ }));
    const region = screen.getByRole("region", { name: "Неделно растојание (km)" });
    const details = await within(region).findByRole("region", { name: /^Недела / });
    const links = await within(details).findAllByRole("link");
    expect(links[0]).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/coach\/analytics\/[^/]+\/activities\//),
    );
  });

  it("shows this week's plan beside the distance, marks activity days and opens a day", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Напредок");
    const toggle = await screen.findByRole("button", { name: /^Неделно растојание \(km\)/ });
    expect(await within(toggle.parentElement!).findByText(/план \d+ km/)).toBeInTheDocument();
    await user.click(toggle);
    const region = screen.getByRole("region", { name: "Неделно растојание (km)" });
    const days = await within(region).findAllByRole("button", { name: /активност/ });
    expect(days.length).toBeGreaterThan(0);
    await user.click(days[0]!);
    const details = await within(region).findByRole("region", { name: /^Недела / });
    const all = within(details).getByRole("button", { name: "Цела недела" });
    const dayLinks = await within(details).findAllByRole("link");
    await user.click(all);
    expect(within(details).queryByRole("button", { name: "Цела недела" })).not.toBeInTheDocument();
    expect((await within(details).findAllByRole("link")).length).toBeGreaterThanOrEqual(
      dayLinks.length,
    );
  });

  it("load bars show km (or hours) under the load", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Напредок");
    await user.click(await screen.findByRole("button", { name: /^Неделно оптоварување/ }));
    const region = screen.getByRole("region", { name: "Неделно оптоварување" });
    const bars = within(within(region).getByRole("group", { name: "Пет недели" })).getAllByRole(
      "button",
    );
    expect(bars.at(-1)).toHaveAccessibleName(/km$/);
  });

  it("the activity mix opens a sport's activities, or lists them under the arrow", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Напредок");
    await user.click(await screen.findByRole("button", { name: /^Активности · 4 недели/ }));
    const region = screen.getByRole("region", { name: "Активности · 4 недели" });
    const arrow = within(region).getAllByRole("button", { name: /^Листај ги активностите/ })[0]!;
    await user.click(arrow);
    expect(arrow).toHaveAttribute("aria-expanded", "true");
    const list = document.getElementById(arrow.getAttribute("aria-controls")!)!;
    expect((await within(list).findAllByRole("link")).length).toBeGreaterThan(0);
    await user.click(within(region).getAllByRole("link", { name: /^Види активности/ })[0]!);
    expect(
      await screen.findByRole("heading", { level: 1, name: /Активности/ }),
    ).toBeInTheDocument();
  });

  it("the coach's mix leads to the athlete's analytics with that sport chosen", async () => {
    const { user } = start();
    await asCoach(user);
    await user.click((await screen.findAllByRole("link", { name: /Влатко Петревски/ }))[0]!);
    await user.click(await screen.findByRole("button", { name: /^Активности · 4 недели/ }));
    const region = screen.getByRole("region", { name: "Активности · 4 недели" });
    await user.click(within(region).getAllByRole("link", { name: /^Види активности/ })[0]!);
    // On the analytics page (the summary on the athlete page has sport chips too).
    const filters = await screen.findByRole("group", { name: "Филтри" });
    expect(within(filters).getByRole("button", { name: "Трчање" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
