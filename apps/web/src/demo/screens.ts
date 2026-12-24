/**
 * Demo only: the list of screens to test one by one (screens.html / admin-screens.html). Each
 * entry opens one screen directly (see deepLink.ts) on a computer or in the phone frame; the
 * tester marks it OK or as a problem with a note, kept in this browser, and copies a report.
 */

export interface Screen {
  id: string;
  name: string;
  /** What to look at, in a few words. */
  check: string;
  as: "athlete" | "coach" | "admin" | "none";
  to?: string;
  open?: string[];
  tab?: string;
  click?: string;
  ai?: boolean;
}

export interface ScreenGroup {
  title: string;
  screens: Screen[];
}

const PROFILE_SECTIONS: [string, string][] = [
  ["Лични податоци", "Име, датум, пол, висина, тежина; вредности „од Garmin“; зачувај"],
  ["Интеграции", "Плочки на вендори, статус, „Постави за главен“, увоз на FIT, редослед"],
  ["HR зони", "Скала со RHR/LTHR/max; од извор / свои; bpm, % max HR, % HRR, % LTHR"],
  ["Планирање", "Автоматски предлог на чекори"],
  ["Изглед и јазик", "Авто/Светла/Темна/Сонце; MK/EN; единици; временска зона"],
  ["Известувања", "Утринска е-пошта, потреба од сон, AI совет (согласност)"],
  ["Улоги", "Спортист / тренер"],
  ["Начини за најава", "Google, е-пошта; не дозволува да се отстрани последниот"],
  ["Лозинка", "Постави / промени; правила; другите уреди се одјавуваат"],
  ["Безбедност при најава", "Passkeys, потврда при најава, безбедносни настани"],
  ["Најавени уреди", "Листа на уреди, одјави уред"],
];

export const MAIN_SCREENS: ScreenGroup[] = [
  {
    title: "Влез",
    screens: [
      {
        id: "signin",
        name: "Најава",
        check: "Е-пошта и лозинка, Google, демо копчиња",
        as: "none",
        to: "/sign-in",
      },
      {
        id: "signup",
        name: "Нова сметка",
        check: "Регистрација, правила за лозинка",
        as: "none",
        to: "/sign-in",
        tab: "Нова сметка",
      },
      {
        id: "signin-coach",
        name: "Најава — тренер",
        check: "„Тренер си?“ режим",
        as: "none",
        to: "/sign-in?coach",
      },
      {
        id: "forgot",
        name: "Заборавена лозинка",
        check: "Испраќање линк, порака",
        as: "none",
        to: "/auth/forgot",
      },
      {
        id: "reset",
        name: "Нова лозинка (од линк)",
        check: "Нова лозинка без токен: јасна порака",
        as: "none",
        to: "/auth/reset",
      },
      {
        id: "confirm",
        name: "Потврда на регистрација",
        check: "Линк без токен: јасна порака",
        as: "none",
        to: "/auth/confirm",
      },
      {
        id: "welcome",
        name: "Добредојде (прв пат)",
        check: "Избор на улога и јазик",
        as: "athlete",
        to: "/welcome",
      },
      {
        id: "notfound",
        name: "Непостоечка страница",
        check: "Порака и врска назад",
        as: "athlete",
        to: "/nema-takva",
      },
    ],
  },
  {
    title: "Спортист — Денес и план",
    screens: [
      {
        id: "today",
        name: "Денес",
        check: "Поздрав, време, спремност, план, недела",
        as: "athlete",
        to: "/",
      },
      {
        id: "today-readiness",
        name: "Денес — спремност",
        check: "Фактори, објаснување (i)",
        as: "athlete",
        to: "/",
        open: ["Спремност за тренинг"],
      },
      {
        id: "today-briefing",
        name: "Денес — утрински брифинг",
        check: "Одлука, причина, измена, како се чувствувам",
        as: "athlete",
        to: "/",
        click: "Детали: Утрински брифинг",
      },
      {
        id: "today-ai",
        name: "Денес — AI совет",
        check: "Совет за денес · AI, 👍/👎",
        as: "athlete",
        to: "/",
        ai: true,
      },
      {
        id: "plan",
        name: "План",
        check: "Цел, недели, тренинзи, детали",
        as: "athlete",
        to: "/plan",
      },
    ],
  },
  {
    title: "Спортист — активности и напредок",
    screens: [
      {
        id: "activities",
        name: "Активности",
        check: "Листа, филтри, увоз, споредба",
        as: "athlete",
        to: "/activities",
      },
      {
        id: "activity",
        name: "Активност — преглед",
        check: "Мапа, бројки, интервали",
        as: "athlete",
        to: "@activity",
      },
      {
        id: "activity-details",
        name: "Активност — детали",
        check: "Графици, зони, сплитови",
        as: "athlete",
        to: "@activity",
        tab: "Детали",
      },
      {
        id: "activity-rating",
        name: "Активност — оценка",
        check: "RPE, чувство, коментар",
        as: "athlete",
        to: "@activity",
        tab: "Оценка",
      },
      {
        id: "compare",
        name: "Споредба на активности",
        check: "До 5 активности, матрица, ротирај телефон",
        as: "athlete",
        to: "/activities/compare",
      },
      {
        id: "share",
        name: "Сподели активност",
        check: "Позадина, тема, формат, податоци, преземи",
        as: "athlete",
        to: "@activity/share",
      },
      {
        id: "progress",
        name: "Напредок",
        check: "Неделен преглед, календар",
        as: "athlete",
        to: "/progress",
      },
      {
        id: "progress-distance",
        name: "Напредок — неделно растојание",
        check: "Столбови по недела, календар, активности",
        as: "athlete",
        to: "/progress",
        open: ["Неделно растојание"],
      },
      {
        id: "progress-load",
        name: "Напредок — неделно оптоварување",
        check: "Оптоварување по недела",
        as: "athlete",
        to: "/progress",
        open: ["Неделно оптоварување"],
      },
      {
        id: "progress-activities",
        name: "Напредок — активности 4 недели",
        check: "Листа по недели",
        as: "athlete",
        to: "/progress",
        open: ["Активности · 4 недели"],
      },
      {
        id: "my-coach",
        name: "Мој тренер",
        check: "Тренер, прогрес, пораки",
        as: "athlete",
        to: "/my-coach",
        open: ["Прогрес"],
      },
    ],
  },
  {
    title: "Спортист — профил",
    screens: [
      {
        id: "profile",
        name: "Профил — преглед",
        check: "Слика, име, групи на секции, одјава",
        as: "athlete",
        to: "/profile",
      },
      ...PROFILE_SECTIONS.map(([title, check]): Screen => ({
        id: `profile-${title}`,
        name: `Профил — ${title}`,
        check,
        as: "athlete",
        to: "/profile",
        open: [title],
      })),
    ],
  },
  {
    title: "Тренер",
    screens: [
      {
        id: "coach",
        name: "Спортисти (табла)",
        check: "Бара внимание, листа, покана",
        as: "coach",
        to: "/coach",
      },
      {
        id: "coach-row",
        name: "Спортисти — отворен спортист",
        check: "Недела, последна активност, извор (на телефон: картички, без отворање)",
        as: "coach",
        to: "/coach",
        open: ["Влатко Петревски"],
      },
      {
        id: "coach-athlete",
        name: "Спортист — детал",
        check: "План, брифинг, напредок, пораки",
        as: "coach",
        to: "@athlete",
      },
      {
        id: "coach-athlete-messages",
        name: "Спортист — пораки",
        check: "Последна порака, одговор",
        as: "coach",
        to: "@athlete",
        open: ["Пораки"],
      },
      {
        id: "coach-analytics",
        name: "Анализи — тим",
        check: "Препораки, волумен, ACWR, форма",
        as: "coach",
        to: "/coach/analytics",
      },
      {
        id: "coach-analytics-athlete",
        name: "Анализи — по спортист",
        check: "Избор на спортист",
        as: "coach",
        to: "/coach/analytics",
        tab: "По спортист",
      },
      {
        id: "coach-analytics-one",
        name: "Анализи на спортист",
        check: "Волумен, форма, напор, спорт, сон",
        as: "coach",
        to: "@analytics",
      },
      {
        id: "coach-planner",
        name: "Планер",
        check: "Недела/месец, тренинзи, структура",
        as: "coach",
        to: "/coach/planner",
      },
      {
        id: "coach-messages",
        name: "Пораки",
        check: "Разговори со спортисти",
        as: "coach",
        to: "/coach/messages",
      },
      {
        id: "coach-profile",
        name: "Профил на тренер",
        check: "Исти секции, тренерски улоги",
        as: "coach",
        to: "/profile",
      },
    ],
  },
];

export const ADMIN_SCREENS: ScreenGroup[] = [
  {
    title: "Админ (само за тебе)",
    screens: [
      {
        id: "admin-signin",
        name: "Најава со passkey",
        check: "Само passkey, јазик",
        as: "none",
        to: "/",
      },
      ...["Преглед", "Приходи", "Корисници", "Региони", "Тренери", "Активности и извори", "AI"].map(
        (tab): Screen => ({
          id: `admin-${tab}`,
          name: `Админ — ${tab}`,
          check:
            tab === "Приходи"
              ? "MRR, наш дел, отказ, пробни, месеци, тренери, држави"
              : tab === "AI"
                ? "Трошок/буџет, по совет, по ден, корисност"
                : "Бројки, графици, табели, (i) објаснувања",
          as: "admin",
          to: "/",
          tab,
        }),
      ),
    ],
  },
];

export interface View {
  theme: string;
  lang: string;
}

/** The address that opens one screen (index.html?…), with the chosen theme and language. */
export function screenHref(s: Screen, view: View): string {
  const q = new URLSearchParams();
  q.set("as", s.as);
  if (s.to) q.set("to", s.to);
  if (s.open?.length) q.set("open", s.open.join(","));
  if (s.tab) q.set("tab", s.tab);
  if (s.click) q.set("click", s.click);
  if (s.ai) q.set("ai", "1");
  if (view.theme !== "auto") q.set("theme", view.theme);
  if (view.lang !== "mk") q.set("lang", view.lang);
  return `?${q.toString()}`;
}

export type Verdict = "" | "ok" | "problem";
export interface Result {
  verdict: Verdict;
  note: string;
}

/** The report to paste back: problems first, with notes, then what is still untested. */
export function report(groups: ScreenGroup[], results: Record<string, Result>): string {
  const all = groups.flatMap((g) => g.screens.map((s) => ({ g: g.title, s })));
  const ok = all.filter((x) => results[x.s.id]?.verdict === "ok");
  const problems = all.filter((x) => results[x.s.id]?.verdict === "problem");
  const open = all.filter((x) => !results[x.s.id]?.verdict);
  const lines = [
    `ActiveN — тестирање на екрани: ${ok.length + problems.length}/${all.length} (OK ${ok.length}, проблеми ${problems.length})`,
  ];
  if (problems.length) {
    lines.push("", "Проблеми:");
    for (const x of problems)
      lines.push(`- ${x.s.name}: ${results[x.s.id]?.note.trim() || "(без опис)"}`);
  }
  const notes = ok.filter((x) => results[x.s.id]?.note.trim());
  if (notes.length) {
    lines.push("", "Забелешки:");
    for (const x of notes) lines.push(`- ${x.s.name}: ${results[x.s.id]?.note.trim()}`);
  }
  if (open.length)
    lines.push("", `Нетестирани (${open.length}): ${open.map((x) => x.s.name).join(", ")}`);
  return lines.join("\n");
}
