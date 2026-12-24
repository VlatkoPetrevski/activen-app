import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_SCREENS, MAIN_SCREENS } from "../src/demo/screens.js";

const PAGE = `
  <select id="theme"><option value="auto">Авто</option><option value="dark">Темна</option></select>
  <select id="lang"><option value="mk">MK</option><option value="en">EN</option></select>
  <span id="progress"></span><div role="progressbar"><div id="bar"></div></div>
  <div id="list"></div><button id="copy"></button><button id="reset"></button>
  <span id="status"></span><textarea id="out" hidden></textarea>`;

async function open(app: "main" | "admin") {
  vi.resetModules();
  document.body.dataset.app = app;
  document.body.innerHTML = PAGE;
  await import("../src/demo/screens-page.js");
}
const count = (groups: typeof MAIN_SCREENS) => groups.flatMap((g) => g.screens).length;

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("screens page", () => {
  it("lists every screen with links for the computer and the phone", async () => {
    await open("main");
    expect(document.querySelectorAll("li.screen")).toHaveLength(count(MAIN_SCREENS));
    expect(document.querySelectorAll("#list h2")).toHaveLength(MAIN_SCREENS.length);
    const first = document.querySelector("li.screen")!;
    const [pc, phone] = first.querySelectorAll("a");
    expect(pc!.getAttribute("href")).toMatch(/^\.\/index\.html\?as=none/);
    expect(phone!.getAttribute("href")).toMatch(/^\.\/phone\.html\?src=%3Fas%3Dnone/);
    expect(document.getElementById("progress")!.textContent).toContain(
      `0 од ${count(MAIN_SCREENS)}`,
    );
  });

  it("keeps verdicts and notes, and counts them", async () => {
    await open("main");
    const li = document.querySelector("li.screen")!;
    const select = li.querySelector("select")!;
    select.value = "problem";
    select.dispatchEvent(new Event("change"));
    const note = li.querySelector("textarea")!;
    note.value = "не се гледа";
    note.dispatchEvent(new Event("input"));
    expect(li.className).toBe("screen problem");
    expect(document.getElementById("progress")!.textContent).toContain("проблеми 1");
    await open("main");
    const again = document.querySelector("li.screen")!;
    expect(again.className).toBe("screen problem");
    expect(again.querySelector("textarea")!.value).toBe("не се гледа");
  });

  it("puts the chosen theme and language into every link", async () => {
    await open("admin");
    expect(document.querySelectorAll("li.screen")).toHaveLength(count(ADMIN_SCREENS));
    expect(document.querySelector("li.screen")!.querySelectorAll("a")).toHaveLength(1);
    const theme = document.getElementById("theme") as HTMLSelectElement;
    theme.value = "dark";
    theme.dispatchEvent(new Event("change"));
    const lang = document.getElementById("lang") as HTMLSelectElement;
    lang.value = "en";
    lang.dispatchEvent(new Event("change"));
    expect(document.querySelector("li.screen a")!.getAttribute("href")).toContain(
      "theme=dark&lang=en",
    );
    expect(JSON.parse(localStorage.getItem("activen.screens.view")!)).toEqual({
      theme: "dark",
      lang: "en",
    });
  });

  it("copies the report, or shows it when the clipboard is blocked", async () => {
    await open("main");
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    document.getElementById("copy")!.click();
    await vi.waitFor(() =>
      expect(document.getElementById("status")!.textContent).toContain("копиран"),
    );
    expect(writeText.mock.calls[0]![0]).toContain("ActiveN");
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) },
    });
    document.getElementById("copy")!.click();
    await vi.waitFor(() => expect(document.getElementById("out")!.hidden).toBe(false));
    expect((document.getElementById("out") as HTMLTextAreaElement).value).toContain("Нетестирани");
  });

  it("clears the results only after a yes", async () => {
    localStorage.setItem(
      "activen.screens.main",
      JSON.stringify({ x: { verdict: "ok", note: "" } }),
    );
    localStorage.setItem("activen.screens.view", "{broken");
    await open("main");
    vi.stubGlobal("confirm", () => false);
    document.getElementById("reset")!.click();
    expect(localStorage.getItem("activen.screens.main")).toContain("ok");
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    vi.stubGlobal("confirm", () => true);
    document.getElementById("reset")!.click();
    expect(localStorage.getItem("activen.screens.main")).toBe("{}");
    expect(reload).toHaveBeenCalled();
  });
});
