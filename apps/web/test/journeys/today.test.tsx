import { screen } from "@testing-library/react";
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
