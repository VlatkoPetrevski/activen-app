import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoApi } from "../src/api/demo.js";
import { finishDeepLink, parseDeepLink, prepareDeepLink } from "../src/demo/deepLink.js";
import { ADMIN_SCREENS, MAIN_SCREENS, report, screenHref } from "../src/demo/screens.js";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("parseDeepLink", () => {
  it("reads who, where, what to open, theme and language from ? or #", () => {
    expect(
      parseDeepLink("?as=coach&to=/coach/planner&open=A, B&tab=T&theme=dark&lang=en&ai=1", ""),
    ).toEqual({
      as: "coach",
      to: "/coach/planner",
      open: ["A", "B"],
      tab: "T",
      click: null,
      theme: "dark",
      lang: "en",
      ai: true,
    });
    expect(parseDeepLink("", "#as=athlete&to=@activity").as).toBe("athlete");
  });
  it("ignores what it does not know, and addresses that are not routes", () => {
    expect(parseDeepLink("?as=root&to=https://evil.example&theme=neon&lang=de", "")).toMatchObject({
      as: null,
      to: null,
      theme: null,
      lang: null,
      ai: false,
    });
  });
});

describe("prepareDeepLink", () => {
  it("signs in the persona, sets the language and resolves the first activity", async () => {
    const api = new DemoApi(() => "mk");
    const to = await prepareDeepLink(
      parseDeepLink("?as=athlete&to=@activity/share&lang=en", ""),
      api,
    );
    expect(sessionStorage.getItem("activen.demo.persona")).toBe("athlete");
    expect(localStorage.getItem("activen.locale")).toBe("en");
    expect(to).toMatch(/^\/activities\/[^/]+\/share$/);
  });
  it("resolves the coach's first athlete and their analytics; switches the AI tip on", async () => {
    const coach = new DemoApi(() => "mk");
    expect(await prepareDeepLink(parseDeepLink("?as=coach&to=@athlete", ""), coach)).toMatch(
      /^\/coach\/athletes\/.+/,
    );
    expect(await prepareDeepLink(parseDeepLink("?as=coach&to=@analytics", ""), coach)).toMatch(
      /^\/coach\/analytics\/.+/,
    );
    sessionStorage.clear();
    const athlete = new DemoApi(() => "mk");
    await prepareDeepLink(parseDeepLink("?as=athlete&ai=1", ""), athlete);
    expect((await athlete.me()).settings.aiBriefing).toBe(true);
    sessionStorage.clear();
    const dark = new DemoApi(() => "mk");
    await prepareDeepLink(parseDeepLink("?as=coach&theme=sun", ""), dark);
    expect((await dark.me()).settings.appearance).toBe("sun");
    expect(document.documentElement.dataset.theme).toBe("sun");
  });
  it("opens the operator with a passkey, and signs out for none", async () => {
    const admin = new DemoApi(() => "mk");
    expect(await prepareDeepLink(parseDeepLink("?as=admin&tab=AI", ""), admin)).toBeNull();
    expect((await admin.me()).user.roles).toContain("admin");
    sessionStorage.setItem("activen.demo.persona", "coach");
    await prepareDeepLink(parseDeepLink("?as=none&to=/sign-in", ""), new DemoApi(() => "mk"));
    expect(sessionStorage.getItem("activen.demo.persona")).toBeNull();
  });
});

describe("finishDeepLink", () => {
  it("opens the named section, selects the tab and presses the button", async () => {
    document.body.innerHTML = `
      <div class="segment-headrow"><button class="segment-toggle" aria-expanded="false"></button>HR зони Од Garmin</div>
      <div role="tab">Приходи</div>
      <button aria-label="Детали: Утрински брифинг"></button>`;
    const toggle = document.querySelector<HTMLButtonElement>(".segment-toggle")!;
    const tab = document.querySelector<HTMLElement>('[role="tab"]')!;
    const details = document.querySelector<HTMLButtonElement>("button[aria-label]")!;
    const clicks = { toggle: vi.fn(), tab: vi.fn(), details: vi.fn() };
    toggle.addEventListener("click", clicks.toggle);
    tab.addEventListener("click", clicks.tab);
    details.addEventListener("click", clicks.details);
    Element.prototype.scrollIntoView = vi.fn();
    await finishDeepLink(
      parseDeepLink("?open=HR зони&tab=Приходи&click=Детали: Утрински брифинг", ""),
    );
    expect(clicks.toggle).toHaveBeenCalledOnce();
    expect(clicks.tab).toHaveBeenCalledOnce();
    expect(clicks.details).toHaveBeenCalledOnce();
  });
});

describe("finishDeepLink on rows and phones", () => {
  it("matches a row by its visible name (avatar left out) and falls back to a tab", async () => {
    document.body.innerHTML = `
      <div class="segment-headrow"><button class="segment-toggle" aria-expanded="false"></button><span aria-hidden="true">ВП</span><strong>Влатко Петревски</strong></div>
      <button role="tab" aria-selected="false">Пораки</button>`;
    const toggle = document.querySelector<HTMLButtonElement>(".segment-toggle")!;
    const tab = document.querySelector<HTMLButtonElement>('[role="tab"]')!;
    const onToggle = vi.fn();
    const onTab = vi.fn();
    toggle.addEventListener("click", onToggle);
    tab.addEventListener("click", onTab);
    Element.prototype.scrollIntoView = vi.fn();
    await finishDeepLink(parseDeepLink("?open=Влатко Петревски,Пораки", ""));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onTab).toHaveBeenCalledOnce();
  });
});

describe("screens list", () => {
  const all = [...MAIN_SCREENS, ...ADMIN_SCREENS].flatMap((g) => g.screens);
  it("has unique ids and an address for each screen", () => {
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const s of all) expect(screenHref(s, { theme: "auto", lang: "mk" })).toMatch(/^\?as=/);
  });
  it("carries the chosen theme and language", () => {
    const s = MAIN_SCREENS[0]!.screens[0]!;
    expect(screenHref(s, { theme: "sun", lang: "en" })).toBe(
      "?as=none&to=%2Fsign-in&theme=sun&lang=en",
    );
  });
  it("reports problems first, then notes, then what is left", () => {
    const groups = [{ title: "G", screens: all.slice(0, 3) }];
    const text = report(groups, {
      [all[0]!.id]: { verdict: "problem", note: "копчето не реагира" },
      [all[1]!.id]: { verdict: "ok", note: "малку бавно" },
    });
    expect(text).toContain("2/3 (OK 1, проблеми 1)");
    expect(text).toContain(`- ${all[0]!.name}: копчето не реагира`);
    expect(text).toContain(`Забелешки:\n- ${all[1]!.name}: малку бавно`);
    expect(text).toContain(`Нетестирани (1): ${all[2]!.name}`);
  });
});
