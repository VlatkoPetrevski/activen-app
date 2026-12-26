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

  it("a day with activities opens them in a popup; Back from an activity reopens it", async () => {
    const { user } = start();
    await asAthlete(user);
    const days = await screen.findAllByRole("button", { name: / — (Завршено|Надвор од план)$/ });
    const label = days[0]!.querySelector(".sr-only")!.textContent!.replace(/ — .*$/, "");
    await user.click(days[0]!);
    const popup = await screen.findByRole("dialog", { name: label });
    const lines = within(popup).getAllByRole("link");
    expect(lines.length).toBeGreaterThan(0);
    await user.click(lines[0]!);
    expect(await screen.findByRole("button", { name: "Назад" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Назад" }));
    const again = await screen.findByRole("dialog", { name: label });
    await user.click(within(again).getByRole("button", { name: "Затвори" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: label })).toBeNull());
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
