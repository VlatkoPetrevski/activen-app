import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { asAdmin, asAthlete, asCoach, nav, start } from "../support/app.js";

/** The coach's team dashboard and the operators' platform dashboard (demo data). */
beforeEach(() => {
  window.location.hash = "";
});

describe("coach team dashboard", () => {
  it("opens on the team: numbers, suggestions, races, charts with their tables", async () => {
    const { user } = start();
    await asCoach(user);
    await nav(user, "Анализи");
    expect(await screen.findByRole("tab", { name: "Тим", selected: true })).toBeInTheDocument();
    // Headline numbers.
    expect(await screen.findByText("Исполнет план (28 д.)")).toBeInTheDocument();
    expect(screen.getByText("Растојание оваа недела")).toBeInTheDocument();
    expect(screen.getByText(/споделуваат активности/)).toBeInTheDocument();
    // Suggestions come with reasons and names.
    const suggestions = screen.getByRole("region", { name: "Препораки" });
    expect(within(suggestions).getAllByRole("listitem").length).toBeGreaterThan(0);
    // Races with days to go and the phase.
    const races = screen.getByRole("region", { name: "Претстојни трки" });
    expect(within(races).getByRole("link", { name: "Мила Стојковска" })).toBeInTheDocument();
    expect(within(races).getAllByText(/^(Тејпер|Специфична фаза|Градење|База)$/).length).toBe(4);
    // Every chart is an image with a name and has its numbers as a table.
    const volume = screen.getByRole("region", { name: "Волумен на тимот" });
    expect(within(volume).getByRole("img", { name: "Волумен на тимот" })).toBeInTheDocument();
    await user.click(within(volume).getByText("Табела со бројки"));
    expect(within(volume).getAllByRole("row").length).toBe(13); // header + 12 weeks
    // Donuts name each part with its share (colour is never the only key).
    const intensity = screen.getByRole("region", { name: "Интензитет" });
    expect(
      within(intensity).getByRole("img", { name: /^Интензитет: Лесно \(RPE 1–4\) \d+/ }),
    ).toBeInTheDocument();
    expect(within(intensity).getByText("Без оценка")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Оптоварување (ACWR)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Форма" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Кога тренира тимот" })).toBeInTheDocument();
  });

  it("sorts the athletes table and keeps athletes who do not share out of the numbers", async () => {
    const { user } = start();
    await asCoach(user);
    await nav(user, "Анализи");
    const table = await screen.findByRole("table", { name: "Сите спортисти" });
    const names = () =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((r) => within(r).getAllByRole("cell")[0]!.textContent ?? "");
    expect(names()).toHaveLength(6);
    await user.click(within(table).getByRole("button", { name: /^Спортист/ }));
    expect(within(table).getByRole("columnheader", { name: /^Спортист/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    const sorted = names();
    expect([...sorted].sort((a, b) => a.localeCompare(b))).toEqual(sorted);
    const lazarova = within(table).getByRole("row", { name: /Марија Лазарова/ });
    expect(lazarova).toHaveTextContent("Не ги споделува активностите");
    // Not judged: no plan percentage without her activities.
    expect(within(lazarova).getAllByRole("cell")[1]).toHaveTextContent("—");
  });
});

describe("platform dashboard", () => {
  it("shows growth, users, regions, coaches and sources to an operator", async () => {
    const { user } = start();
    await asAdmin(user);
    // Platform data opens after a passkey check (step-up).
    expect(await screen.findByRole("heading", { name: "Потврди дека си ти" })).toBeInTheDocument();
    expect(screen.queryByText("Залепеност (DAU/MAU)")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Потврди со passkey" }));
    expect(await screen.findByText("Залепеност (DAU/MAU)")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Раст на корисници" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Корисници" }));
    const cohorts = await screen.findByRole("table", {
      name: "Задржување по месец на регистрација",
    });
    expect(within(cohorts).getAllByRole("row")).toHaveLength(7);

    await user.click(screen.getByRole("tab", { name: "Региони" }));
    const regions = await screen.findByRole("table", { name: "Региони" });
    expect(within(regions).getAllByRole("row")[1]).toHaveTextContent("Северна Македонија");
    // Countries with fewer than 3 users are folded into "Other".
    expect(within(regions).getByRole("rowheader", { name: "Друго" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Тренери" }));
    expect(await screen.findByText("Спортисти по тренер")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Најголеми тимови" })).toHaveTextContent(
      "Ана Стојанова",
    );

    await user.click(screen.getByRole("tab", { name: "Активности и извори" }));
    expect(
      await screen.findByRole("img", { name: /^Извори на активности: Garmin/ }),
    ).toBeInTheDocument();
  });

  it("is not reachable for athletes or coaches", async () => {
    const { user, api } = start();
    await asAthlete(user);
    expect(screen.queryByRole("link", { name: "Платформа" })).toBeNull();
    await expect(api.adminOverview()).rejects.toMatchObject({ status: 403 });
    await waitFor(() => expect(screen.queryByText("Платформа ActiveN")).toBeNull());
  });
});
