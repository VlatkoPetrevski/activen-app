import type { Api } from "../api/api.js";
import { confirmWithPasskey } from "../lib/passkeys.js";
import { applyAppearance } from "../lib/theme.js";

/**
 * Demo only: open one screen directly, for testing the screens one by one (screens.html).
 * The address says who is signed in, where to go and what to open:
 *
 *   index.html?as=athlete&to=/profile&open=HR зони&theme=dark&lang=en
 *
 * - as: athlete | coach | admin | none (signed out);
 * - to: the route; `@activity`, `@athlete` stand for the first sample activity / athlete;
 * - open: section titles to open (comma-separated), as written on the screen;
 * - tab: a tab to select (its title); click: a button or link to press after opening;
 * - theme: auto | light | dark | sun; lang: mk | en; ai=1 switches the AI tip on first.
 * The same works after `#` (`index.html#as=coach&to=/coach/planner`), for hosts that drop `?`.
 */
export interface DeepLink {
  as: "athlete" | "coach" | "admin" | "none" | null;
  to: string | null;
  open: string[];
  tab: string | null;
  click: string | null;
  theme: "auto" | "light" | "dark" | "sun" | null;
  lang: "mk" | "en" | null;
  /** Switch the AI tip on first (the demo athlete is on a Plan trial). */
  ai: boolean;
}

export function parseDeepLink(search: string, hash: string): DeepLink {
  const params = new URLSearchParams(search);
  const fromHash = new URLSearchParams(hash.replace(/^#\??/, ""));
  const get = (k: string) => params.get(k) ?? fromHash.get(k);
  const pick = <T extends string>(v: string | null, allowed: readonly T[]): T | null =>
    v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : null;
  const to = get("to");
  return {
    as: pick(get("as"), ["athlete", "coach", "admin", "none"] as const),
    to: to && (to.startsWith("/") || to.startsWith("@")) ? to : null,
    open: (get("open") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    tab: get("tab"),
    click: get("click"),
    theme: pick(get("theme"), ["auto", "light", "dark", "sun"] as const),
    lang: pick(get("lang"), ["mk", "en"] as const),
    ai: get("ai") === "1",
  };
}

const PERSONA_KEY = "activen.demo.persona";

/**
 * Before the app starts: language, color scheme and who is signed in. Returns the route to
 * open (placeholders resolved against the sample data) or null for the normal start.
 */
export async function prepareDeepLink(link: DeepLink, api: Api): Promise<string | null> {
  try {
    if (link.lang) {
      localStorage.setItem("activen.locale", link.lang);
      document.documentElement.lang = link.lang;
    }
    if (link.as === "none" || link.as === "admin") sessionStorage.removeItem(PERSONA_KEY);
    else if (link.as) sessionStorage.setItem(PERSONA_KEY, link.as);
  } catch {
    // Storage blocked: the screen still opens, signed out.
  }
  if (link.theme) applyAppearance(link.theme);
  if (link.as === "admin" && api.signInDemo) {
    await api.signInDemo("admin");
    await confirmWithPasskey(api);
  }
  const signedIn = link.as === "athlete" || link.as === "coach" || link.as === "admin";
  // Signing in applies the account's saved scheme, so the link's goes into the account too.
  if (signedIn && (link.theme || link.ai) && (await api.restoreSession())) {
    await api.updateSettings({
      ...(link.theme && { appearance: link.theme }),
      ...(link.ai && link.as === "athlete" && { aiBriefing: true }),
    });
  }
  if (!link.to) return null;
  if (link.to === "@activity" || link.to.startsWith("@activity/")) {
    await api.restoreSession();
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
    const list = await api.activities(from, today);
    const first = [...list].sort((a, b) => b.startTimeInSeconds - a.startTimeInSeconds)[0];
    return first ? `/activities/${first.id}${link.to.slice("@activity".length)}` : "/activities";
  }
  if (link.to.startsWith("@athlete")) {
    await api.restoreSession();
    const first = (await api.coachAthletes()).find((a) => a.status === "active");
    const rest = link.to.slice("@athlete".length);
    return first ? `/coach/athletes/${first.athleteId}${rest}` : "/coach";
  }
  if (link.to.startsWith("@analytics")) {
    await api.restoreSession();
    const first = (await api.coachAthletes()).find((a) => a.status === "active");
    return first ? `/coach/analytics/${first.athleteId}` : "/coach/analytics";
  }
  return link.to;
}

/** Waits for an element (the screen loads lazily), up to a few seconds. */
async function waitFor<T>(find: () => T | null, ms = 8000): Promise<T | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const found = find();
    if (found) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** After the app is up: open the named sections, select the tab, press the button. */
/** A row's visible text: avatars and icons (aria-hidden) left out. */
function visibleText(node: Element): string {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return norm(copy.textContent);
}

function findRow(title: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(".segment-headrow")].find((r) =>
      visibleText(r).startsWith(norm(title)),
    ) ?? null
  );
}

export async function finishDeepLink(link: DeepLink): Promise<void> {
  for (const title of link.open) {
    // A section; on a phone some pages show their sections as tabs instead.
    const target = await waitFor(() => {
      const row = findRow(title);
      if (row) return row.querySelector<HTMLButtonElement>(".segment-toggle");
      return (
        [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
          (t) => norm(t.textContent) === norm(title),
        ) ?? null
      );
    });
    if (target?.getAttribute("role") === "tab") target.click();
    else if (target && target.getAttribute("aria-expanded") !== "true") target.click();
  }
  if (link.tab) {
    const tab = await waitFor(
      () =>
        [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
          (t) => norm(t.textContent) === norm(link.tab),
        ) ?? null,
    );
    tab?.click();
  }
  if (link.click) {
    const target = await waitFor(
      () =>
        [...document.querySelectorAll<HTMLElement>("button, a")].find(
          (b) =>
            norm(b.textContent) === norm(link.click) ||
            norm(b.getAttribute("aria-label")) === norm(link.click),
        ) ?? null,
    );
    target?.click();
  }
  const first = link.open[0];
  if (first) {
    findRow(first)?.scrollIntoView({ block: "start" });
  }
}
