import { createTranslator, en } from "@activen/i18n";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { HELP, TERM_LABELS } from "../../src/help/topics.js";
import { asAthlete, asCoach, nav, rowOf, start } from "../support/app.js";

beforeEach(() => {
  sessionStorage.clear();
});

describe("section explanations (the discreet i)", () => {
  it("every topic and term has its text in every language", () => {
    const keys = new Set(Object.keys(en));
    for (const topic of Object.keys(HELP)) expect(keys.has(`help.${topic}`), topic).toBe(true);
    for (const term of Object.keys(TERM_LABELS)) expect(keys.has(`term.${term}`), term).toBe(true);
    // Every listed term exists.
    for (const [topic, h] of Object.entries(HELP))
      for (const term of (h as { terms?: string[] }).terms ?? [])
        expect(term in TERM_LABELS, `${topic}: ${term}`).toBe(true);
    // Macedonian has its own text (the catalogs share keys; see the i18n tests).
    const mk = createTranslator("mk");
    expect(mk.t("help.hrZones" as never)).toMatch(/зони/);
  });

  it("a row that holds an i is named by its content only, the i by its own label", async () => {
    const { user } = start();
    await asAthlete(user);
    const info = await screen.findByRole("button", { name: "Што е ова: Спремност за тренинг" });
    expect(info).toHaveAccessibleName("Што е ова: Спремност за тренинг");
    // Per the accessible-name spec, a row named from its content (aria-labelledby) skips a
    // descendant whose own name comes from a hidden label: no aria-label, no text of its own.
    // (Chrome applies this; jsdom's name library does not, so check the structure here and
    // the name itself in Chrome with tools/qa/flows.py.)
    const row = screen.getByRole("button", { name: /^Спремност за тренинг/ });
    expect(rowOf(row)).toContainElement(info);
    expect(info).not.toHaveAttribute("aria-label");
    expect(info.textContent?.trim()).toBe("");
    const label = document.getElementById(info.getAttribute("aria-labelledby") ?? "");
    expect(label).not.toBeNull();
    expect(label).not.toBeVisible();
    expect(rowOf(row)).toContainElement(label);
  });

  it("explains the heart-rate zones and their abbreviations, then closes with Escape", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, /^Профил \S+$/);
    const info = await screen.findByRole("button", { name: "Што е ова: HR зони" });
    // Opening the explanation does not open the section.
    const section = screen.getByRole("button", { name: /^HR зони/ });
    await user.click(info);
    expect(section).toHaveAttribute("aria-expanded", "false");
    expect(info).toHaveAttribute("aria-expanded", "true");
    const pop = screen.getByRole("dialog", { name: "HR зони" });
    expect(within(pop).getByText(/Прво се земаат од апликацијата на саатот/)).toBeInTheDocument();
    // The terms stay in English; their meaning is translated.
    expect(within(pop).getByText("AeT")).toBeInTheDocument();
    expect(within(pop).getByText(/Аеробен праг/)).toBeInTheDocument();
    expect(within(pop).getByText("bpm")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "HR зони" })).toBeNull());
    expect(info).toHaveFocus();
  });

  it("explains the coach's team charts, and a click outside closes it", async () => {
    const { user } = start();
    await asCoach(user);
    await nav(user, /^Анализи/);
    const info = await screen.findByRole("button", { name: "Што е ова: Оптоварување (ACWR)" });
    await user.click(info);
    const pop = screen.getByRole("dialog", { name: "Оптоварување (ACWR)" });
    expect(within(pop).getByText(/0,8–1,3/)).toBeInTheDocument();
    expect(within(pop).getByText("ACWR")).toBeInTheDocument();
    await user.click(document.body);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Оптоварување (ACWR)" })).toBeNull(),
    );
  });
});
