import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { asAthlete, start } from "../support/app.js";

beforeEach(() => {
  window.location.hash = "";
});

describe("weather place", () => {
  it("changes the weather's city with the edit button", async () => {
    const { user } = start();
    await asAthlete(user);
    const weather = await screen.findByRole("button", {
      name: /^Делумно облачно|^Ведро|^Облачно|^Магла|^Дожд|^Снег|^Невреме|^Претежно/,
    });
    await user.click(weather);
    await user.click(await screen.findByRole("button", { name: /^Измени место за времето/ }));
    await user.type(screen.getByRole("textbox", { name: "Барај град" }), "Охр{Enter}");
    await user.click(await screen.findByRole("button", { name: "Охрид" }));
    expect(
      await screen.findByRole("button", { name: /^Измени место за времето \(Охрид\)/ }),
    ).toBeInTheDocument();
  });
});

describe("weather by the hour", () => {
  it("reads any hour: the slider moves with the keys and says that hour's weather", async () => {
    const { user } = start();
    await asAthlete(user);
    await user.click(
      await screen.findByRole("button", {
        name: /^Делумно облачно|^Ведро|^Облачно|^Магла|^Дожд|^Снег|^Невреме|^Претежно/,
      }),
    );
    const hours = await screen.findByRole("slider", { name: "Денес по часови" });
    const first = Number(hours.getAttribute("aria-valuenow"));
    hours.focus();
    await user.keyboard("{ArrowRight}");
    expect(Number(hours.getAttribute("aria-valuenow"))).toBe(Math.min(23, first + 1));
    await user.keyboard("{Home}");
    expect(hours).toHaveAttribute("aria-valuenow", "0");
    // The hour's sky, temperature, feels-like, rain, wind and air, in words.
    expect(hours.getAttribute("aria-valuetext")).toMatch(
      /^00:00 · .+ · -?\d+° · Се чувствува како -?\d+° · Врнежи \d+ % · Ветер .+ · Воздух: .+$/,
    );
  });
});

describe("morning briefing", () => {
  it("shows only the verdict until opened; the arrow opens and closes the reasons", async () => {
    const { user } = start();
    await asAthlete(user);
    const card = await screen.findByRole("region", { name: "Утрински брифинг" });
    const arrow = within(card).getByRole("button", { name: "Детали: Утрински брифинг" });
    expect(arrow).toHaveAttribute("aria-expanded", "false");
    expect(within(card).getByRole("heading", { level: 2 })).toBeVisible();
    await user.click(arrow);
    expect(arrow).toHaveAttribute("aria-expanded", "true");
    await user.click(arrow);
    expect(arrow).toHaveAttribute("aria-expanded", "false");
  });
});
