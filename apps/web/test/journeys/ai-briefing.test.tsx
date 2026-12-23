import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asAthlete, nav, start } from "../support/app.js";

/** The AI tip in the morning briefing (ADR-0018): Plan / Coach, after the athlete agrees. */
beforeEach(() => {
  window.location.hash = "";
});

describe("AI tip in the morning briefing", () => {
  it("is offered, switched on with consent in the profile, then shown and rated", async () => {
    const { user, api } = start();
    const feedback = vi.spyOn(api, "briefingAiFeedback");
    await asAthlete(user);
    const card = await screen.findByRole("region", { name: "Утрински брифинг" });
    // Off: the open card offers it, with the way to switch it on.
    await user.click(within(card).getByRole("button", { name: "Детали: Утрински брифинг" }));
    expect(within(card).getByText(/краток совет од AI/)).toBeInTheDocument();
    await user.click(within(card).getByRole("link", { name: "Вклучи во Профил" }));

    const section = await screen.findByRole("button", { name: /^Известувања/ });
    await user.click(section);
    const toggle = screen.getByRole("checkbox", { name: /AI совет во утринскиот брифинг/ });
    // The consent says what goes where.
    expect(toggle).toHaveAccessibleDescription(/Anthropic.*без име и е-пошта/);
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());

    await nav(user, "Денес");
    const today = await screen.findByRole("region", { name: "Утрински брифинг" });
    // Shown even with the card closed: the decision stays ActiveN's.
    expect(await within(today).findByText("Совет за денес · AI")).toBeInTheDocument();
    expect(within(today).getByText("Одлуката е на ActiveN; текстот е од AI.")).toBeInTheDocument();
    const up = within(today).getByRole("button", { name: "Корисно" });
    await user.click(up);
    expect(up).toHaveAttribute("aria-pressed", "true");
    expect(feedback).toHaveBeenLastCalledWith(expect.any(String), 1);
    await user.click(up);
    expect(up).toHaveAttribute("aria-pressed", "false");
    expect(feedback).toHaveBeenLastCalledWith(expect.any(String), null);
  });

  it("is part of Plan: without a subscription the switch is closed and the tip is locked", async () => {
    const { user, api } = start();
    // No subscription: free.
    const me = api.me.bind(api);
    vi.spyOn(api, "me").mockImplementation(async () => {
      (api as unknown as { me_(): { subscriptions: unknown[] } }).me_().subscriptions = [];
      return {
        ...(await me()),
        entitlements: { tier: "free", trainingPlan: false, aiBriefing: false, trial: false },
      };
    });
    await asAthlete(user);
    await nav(user, /^Профил \S+$/);
    const section = await screen.findByRole("button", { name: /^Известувања/ });
    await user.click(section);
    const toggle = await screen.findByRole("checkbox", { name: /AI совет во утринскиот брифинг/ });
    await waitFor(() => expect(toggle).toBeDisabled());
    expect(toggle.closest("label")).toHaveTextContent(/Plan$/);
    await nav(user, "Денес");
    const card = await screen.findByRole("region", { name: "Утрински брифинг" });
    await user.click(within(card).getByRole("button", { name: "Детали: Утрински брифинг" }));
    expect(await within(card).findByText(/дел од Plan и Coach/)).toBeInTheDocument();
  });
});
