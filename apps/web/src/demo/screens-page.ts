import {
  ADMIN_SCREENS,
  MAIN_SCREENS,
  report,
  screenHref,
  type Result,
  type Screen,
  type ScreenGroup,
  type View,
} from "./screens.js";

/**
 * screens.html / admin-screens.html: every screen of the demo in one list, to test one by one.
 * Results stay in this browser (localStorage); "Copy report" puts them on the clipboard.
 */
const app = document.body.dataset.app === "admin" ? "admin" : "main";
const groups: ScreenGroup[] = app === "admin" ? ADMIN_SCREENS : MAIN_SCREENS;
const KEY = `activen.screens.${app}`;
const VIEW_KEY = "activen.screens.view";

function load<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as T) };
  } catch {
    return fallback;
  }
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode: results last for this visit only.
  }
}

const results: Record<string, Result> = load(KEY, {});
const view: View = load(VIEW_KEY, { theme: "auto", lang: "mk" });
const all = groups.flatMap((g) => g.screens);

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) node.className = cls;
  Object.assign(node, rest);
  node.append(...children);
  return node;
};

const progress = document.getElementById("progress") as HTMLElement;
const bar = document.getElementById("bar") as HTMLElement;
function updateProgress() {
  const done = all.filter((s) => results[s.id]?.verdict).length;
  const bad = all.filter((s) => results[s.id]?.verdict === "problem").length;
  progress.textContent = `Тестирани ${done} од ${all.length} · проблеми ${bad}`;
  bar.style.width = `${Math.round((done / all.length) * 100)}%`;
  bar.parentElement?.setAttribute("aria-valuenow", String(done));
  bar.parentElement?.setAttribute("aria-valuemax", String(all.length));
}

function row(s: Screen, n: number): HTMLElement {
  const r = results[s.id] ?? { verdict: "", note: "" };
  const li = el("li", { class: `screen ${r.verdict}` });
  const open = el("a", { class: "btn", target: "_blank", rel: "noopener", textContent: "Отвори" });
  const phone = el("a", {
    class: "btn ghost",
    target: "_blank",
    rel: "noopener",
    textContent: "Телефон",
  });
  const setLinks = () => {
    const q = screenHref(s, view);
    open.href = `./index.html${q}`;
    phone.href = `./phone.html?src=${encodeURIComponent(q)}`;
    open.setAttribute("aria-label", `Отвори: ${s.name}`);
    phone.setAttribute("aria-label", `Телефон: ${s.name}`);
  };
  setLinks();
  document.addEventListener("viewchange", setLinks);

  const verdict = el("select", {
    "aria-label": `Резултат: ${s.name}`,
  } as Partial<HTMLSelectElement>);
  verdict.setAttribute("aria-label", `Резултат: ${s.name}`);
  for (const [value, label] of [
    ["", "Не е тестирано"],
    ["ok", "Во ред"],
    ["problem", "Проблем"],
  ] as const)
    verdict.append(el("option", { value, textContent: label, selected: r.verdict === value }));
  const note = el("textarea", {
    rows: 2,
    placeholder: "Што не е во ред, или забелешка…",
    value: r.note,
  });
  note.setAttribute("aria-label", `Забелешка: ${s.name}`);
  const save = () => {
    results[s.id] = { verdict: verdict.value as Result["verdict"], note: note.value };
    li.className = `screen ${verdict.value}`;
    store(KEY, results);
    updateProgress();
  };
  verdict.addEventListener("change", save);
  note.addEventListener("input", save);

  li.append(
    el(
      "div",
      { class: "head" },
      el("span", { class: "num", textContent: String(n) }),
      el(
        "div",
        { class: "what" },
        el("strong", { textContent: s.name }),
        el("span", { textContent: s.check }),
      ),
      // The operator panel has no phone frame: only the computer view.
      el("div", { class: "actions" }, ...(app === "admin" ? [open] : [open, phone])),
    ),
    el("div", { class: "result" }, verdict, note),
  );
  return li;
}

const list = document.getElementById("list") as HTMLElement;
let n = 0;
for (const g of groups) {
  const ol = el("ol", { class: "screens" });
  for (const s of g.screens) ol.append(row(s, ++n));
  list.append(el("section", {}, el("h2", { textContent: g.title }), ol));
}
updateProgress();

const theme = document.getElementById("theme") as HTMLSelectElement;
const lang = document.getElementById("lang") as HTMLSelectElement;
theme.value = view.theme;
lang.value = view.lang;
const changed = () => {
  view.theme = theme.value;
  view.lang = lang.value;
  store(VIEW_KEY, view);
  document.dispatchEvent(new Event("viewchange"));
};
theme.addEventListener("change", changed);
lang.addEventListener("change", changed);

const status = document.getElementById("status") as HTMLElement;
document.getElementById("copy")?.addEventListener("click", () => {
  const text = report(groups, results);
  void navigator.clipboard.writeText(text).then(
    () => (status.textContent = "Извештајот е копиран: залепи го во разговорот."),
    () => {
      const out = document.getElementById("out") as HTMLTextAreaElement;
      out.hidden = false;
      out.value = text;
      out.select();
      status.textContent = "Копирај го текстот подолу.";
    },
  );
});
document.getElementById("reset")?.addEventListener("click", () => {
  if (!confirm("Да се избришат сите резултати?")) return;
  store(KEY, {});
  location.reload();
});
