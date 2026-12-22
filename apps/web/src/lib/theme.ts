import type { Appearance } from "@activen/domain";

/** Where the choice is remembered on this device, so public/theme-boot.js can apply it early. */
export const APPEARANCE_KEY = "activen.appearance";

export type Theme = "light" | "dark" | "sun";

/** Browser-bar color per theme (the app header's color). */
const THEME_COLOR: Record<Theme, string> = { light: "#B5482B", dark: "#1C1815", sun: "#FFFFFF" };

const darkQuery = () =>
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

/** The theme a choice shows now ("auto" follows the system). */
export function resolveTheme(choice: Appearance): Theme {
  if (choice !== "auto") return choice;
  return darkQuery()?.matches ? "dark" : "light";
}

export function storedAppearance(): Appearance {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY);
    return v === "light" || v === "dark" || v === "sun" || v === "auto" ? v : "auto";
  } catch {
    return "auto";
  }
}

let unlisten: (() => void) | null = null;

/** Applies a choice to the page, remembers it on this device and follows the system for "auto". */
export function applyAppearance(choice: Appearance): void {
  if (typeof document === "undefined") return;
  try {
    localStorage.setItem(APPEARANCE_KEY, choice);
  } catch {
    // Private mode: the theme still applies for this visit.
  }
  const set = () => {
    const theme = resolveTheme(choice);
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
  };
  set();
  unlisten?.();
  unlisten = null;
  const mq = darkQuery();
  if (choice === "auto" && mq) {
    mq.addEventListener("change", set);
    unlisten = () => mq.removeEventListener("change", set);
  }
}
