import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { asAdmin, asAthlete, asCoach, nav, start, startAdmin } from "../support/app.js";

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
  it("is its own app: an operator signs in with a passkey and sees growth, users, regions, coaches and sources", async () => {
    const { user } = startAdmin();
    // Only a passkey: no Google, email or demo personas here.
    expect(await screen.findByRole("heading", { name: "Платформа ActiveN" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Пробај како/ })).toBeNull();
    await asAdmin(user);
    // Signing in with the passkey is the fresh check the data needs: no second prompt.
    expect(await screen.findByText("Залепеност (DAU/MAU)")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Потврди дека си ти" })).toBeNull();
    expect(screen.getByRole("img", { name: "Раст на корисници" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Корисници" }));
    const cohorts = await screen.findByRole("table", {
      name: "Задржување по месец на регистрација",
    });
    expect(within(cohorts).getAllByRole("row")).toHaveLength(7);
    // A wide table scrolls sideways on a phone: its scroll area is a named, focusable region.
    const scroller = screen.getByRole("region", {
      name: "Табела: Задржување по месец на регистрација",
    });
    expect(scroller).toContainElement(cohorts);
    expect(scroller).toHaveAttribute("tabindex", "0");

    await user.click(screen.getByRole("tab", { name: "Региони" }));
    const regions = await screen.findByRole("table", { name: "Региони" });
    expect(regions.closest("[role=region]")).toHaveAttribute("tabindex", "0");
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

    // Revenue: MRR, our share, tiers, churn and trials; MRR by month; coaches; countries.
    await user.click(screen.getByRole("tab", { name: "Приходи" }));
    expect((await screen.findAllByText("Наш дел (MRR)")).length).toBeGreaterThan(0);
    for (const label of ["MRR", "Платени спортисти", "ARPU", "Отказ (30 дена)", "Пробен → платен"])
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /^MRR по месец/ })).toBeInTheDocument();
    const coaches = screen.getByRole("table", { name: "Тренери по приход" });
    expect(within(coaches).getAllByRole("row").length).toBeGreaterThan(2);
    expect(within(coaches).getByRole("rowheader", { name: "Марко Стојанов" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Приход по држава" })).toHaveTextContent(
      "Северна Македонија",
    );
    expect(screen.getByText(/Оспорени/)).toBeInTheDocument();

    // AI: cost against the budget, per tip, use per day, feedback.
    await user.click(screen.getByRole("tab", { name: "AI" }));
    expect(await screen.findByText("Потрошено овој месец")).toBeInTheDocument();
    expect(screen.getByText(/^од .*20.* буџет \(\d+ %\)$/)).toBeInTheDocument();
    expect(screen.getByText("claude-haiku-5-5")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Совети по ден/ })).toBeInTheDocument();
    expect(screen.getByText("412 да · 37 не")).toBeInTheDocument();
  });

  it("is not part of the athlete and coach app", async () => {
    const { user, api } = start();
    // No way in from the app's sign-in…
    expect(await screen.findByRole("button", { name: "Пробај како спортист" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /администратор/ })).toBeNull();
    await asAthlete(user);
    // …nor a link once signed in, and the data is refused.
    expect(screen.queryByRole("link", { name: "Платформа" })).toBeNull();
    await expect(api.adminOverview()).rejects.toMatchObject({ status: 403 });
    await waitFor(() => expect(screen.queryByText("Платформа ActiveN")).toBeNull());
  });

  it("shows nothing of the platform to a signed-in account that is not an operator", async () => {
    sessionStorage.setItem("activen.demo.persona", "athlete");
    const { user } = startAdmin();
    expect(await screen.findByRole("heading", { name: "Нема пристап" })).toBeInTheDocument();
    expect(screen.queryByText("Залепеност (DAU/MAU)")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Одјави се" }));
    expect(await screen.findByRole("button", { name: "Најави се со passkey" })).toBeInTheDocument();
  });
});
