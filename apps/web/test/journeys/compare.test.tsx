import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { asAthlete, nav, start } from "../support/app.js";

beforeEach(() => {
  sessionStorage.clear();
});

describe("compare activities", () => {
  it("picks runs only, at most five, and shows them as a matrix", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Активности");
    await user.click(await screen.findByRole("button", { name: "Спореди" }));
    const list = await screen.findByRole("list", { name: "Активности" });
    const boxes = within(list).getAllByRole("checkbox");
    // The first run, then a second one.
    const runs = boxes.filter((b) => b.closest("label")?.textContent?.includes("трчање"));
    await user.click(runs[0]!);
    await user.click(runs[1]!);
    // Strength now cannot be added: not the same kind.
    const strength = boxes.find((b) => b.closest("label")?.textContent?.includes("Сила"));
    if (strength) expect(strength).toBeDisabled();
    const bar = screen.getByRole("region", { name: "Споредба на активности" });
    expect(bar).toHaveTextContent("Избрани 2 од 5");
    await user.click(within(bar).getByRole("button", { name: "Спореди (2)" }));

    const matrix = await screen.findByRole("table");
    const head = within(matrix)
      .getAllByRole("columnheader")
      .map((c) => c.textContent);
    expect(head.slice(0, 4)).toEqual(["Активност", "Растојание", "Време", "Темпо"]);
    expect(within(matrix).getAllByRole("rowheader")).toHaveLength(2);
    expect(within(matrix).getAllByText("(најдобро)").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Назад" }));
    expect(await screen.findByRole("button", { name: "Спореди" })).toBeInTheDocument();
  });
});
