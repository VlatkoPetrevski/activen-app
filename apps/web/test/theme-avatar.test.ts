import { afterEach, describe, expect, it, vi } from "vitest";
import { cropRect } from "../src/lib/avatar.js";
import {
  APPEARANCE_KEY,
  applyAppearance,
  resolveTheme,
  storedAppearance,
} from "../src/lib/theme.js";

function mockSystemDark(dark: boolean) {
  const listeners = new Set<() => void>();
  const mq = {
    matches: dark,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("matchMedia", () => mq);
  window.matchMedia = (() => mq) as unknown as typeof window.matchMedia;
  return {
    flip(next: boolean) {
      mq.matches = next;
      listeners.forEach((fn) => fn());
    },
    listeners,
  };
}

describe("theme", () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it("follows the system for auto and keeps an explicit choice", () => {
    mockSystemDark(true);
    expect(resolveTheme("auto")).toBe("dark");
    expect(resolveTheme("sun")).toBe("sun");
    expect(resolveTheme("light")).toBe("light");
  });

  it("applies the theme, remembers it on the device and follows system changes for auto", () => {
    const system = mockSystemDark(false);
    applyAppearance("auto");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe("auto");
    system.flip(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
    applyAppearance("sun");
    expect(document.documentElement.dataset.theme).toBe("sun");
    expect(system.listeners.size).toBe(0); // an explicit theme stops following the system
    system.flip(false);
    expect(document.documentElement.dataset.theme).toBe("sun");
    expect(storedAppearance()).toBe("sun");
    localStorage.setItem(APPEARANCE_KEY, "neon");
    expect(storedAppearance()).toBe("auto");
  });
});

describe("photo crop", () => {
  it("takes the largest centered square at zoom 1", () => {
    expect(cropRect(400, 300, { zoom: 1, x: 0, y: 0 })).toEqual({ sx: 50, sy: 0, side: 300 });
  });
  it("zooms in and moves within the picture, never outside", () => {
    expect(cropRect(400, 300, { zoom: 2, x: -1, y: 1 })).toEqual({ sx: 0, sy: 150, side: 150 });
    expect(cropRect(400, 300, { zoom: 2, x: 5, y: -5 })).toEqual({ sx: 250, sy: 0, side: 150 });
  });
});
