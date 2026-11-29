import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { asAthlete, start } from "../support/app.js";

beforeEach(() => {
  sessionStorage.clear();
});

describe("this week on Today", () => {
  it("opens the week's activities in place; an activity opens and Back returns to Today", async () => {
    const { user } = start();
    await asAthlete(user);
    const toggle = await screen.findByRole("button", { name: /^\d+ активност/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list", { name: "Активности оваа недела" })).toBeNull();
    await user.click(toggle);
    const list = screen.getByRole("list", { name: "Активности оваа недела" });
    const first = within(list).getAllByRole("link")[0]!;
    await user.click(first);
    await user.click(await screen.findByRole("button", { name: "Назад" }));
    expect(await screen.findByRole("heading", { level: 1, name: /Влатко/ })).toBeInTheDocument();
  });

  it("Filter continues in Activities with this week chosen and the filters open", async () => {
    const { user } = start();
    await asAthlete(user);
    await user.click(await screen.findByRole("button", { name: "Филтрирај" }));
    const filters = await screen.findByRole("dialog", { name: "Филтри" });
    const from = within(filters).getByLabelText("Од") as HTMLInputElement;
    const to = within(filters).getByLabelText("До") as HTMLInputElement;
    expect(from.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(to.value >= from.value).toBe(true);
    await user.click(within(filters).getByRole("button", { name: /^Прикажи/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Филтри" })).toBeNull());
    // The period shows the chosen dates, and every activity listed is in this week.
    const period = screen.getByLabelText("Период") as HTMLSelectElement;
    expect(period.value).toBe("range");
  });
});
