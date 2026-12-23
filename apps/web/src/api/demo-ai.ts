import type { BriefingDto } from "@activen/contracts";
import type { ReadinessFactor } from "@activen/domain";

type Lang = "mk" | "en";

const hours = (s: number) => Math.round((s / 3600) * 10) / 10;

/** One sentence on the weakest factor, with the athlete's own numbers. */
function why(f: ReadinessFactor | undefined, lang: Lang): string {
  const mk = lang === "mk";
  if (!f || f.value === null)
    return mk
      ? "Ноќта и пулсот се во рамките на вообичаеното за тебе."
      : "Your night and heart rate are within your usual range.";
  const v = f.value;
  const b = f.baseline;
  switch (f.key) {
    case "restingHr":
      return mk
        ? `Пулсот во мирување е ${v}${b !== null ? `, ${Math.round(v - b)} над вообичаените ${Math.round(b)}` : ""}, па телото уште се опоравува.`
        : `Resting heart rate is ${v}${b !== null ? `, ${Math.round(v - b)} above your usual ${Math.round(b)}` : ""}, so you are still recovering.`;
    case "hrv":
      return mk
        ? `HRV е ${Math.round(v)} ms${b !== null ? ` наспроти вообичаените ${Math.round(b)}` : ""}: нервниот систем е под оптоварување.`
        : `HRV is ${Math.round(v)} ms${b !== null ? ` against your usual ${Math.round(b)}` : ""}: your nervous system is under strain.`;
    case "sleep":
      return f.unit === "seconds"
        ? mk
          ? `Спиеше околу ${hours(v)} ч${b !== null ? `, помалку од твоите ${hours(b)} ч` : ""}.`
          : `You slept about ${hours(v)} h${b !== null ? `, less than your ${hours(b)} h` : ""}.`
        : mk
          ? `Оценката на сонот е ${v}.`
          : `Your sleep score is ${v}.`;
    default:
      return mk
        ? `Оптоварувањето во последната недела е ${Math.round(v * 100)} % од вообичаеното.`
        : `Last week's load is ${Math.round(v * 100)} % of your usual.`;
  }
}

/**
 * The demo's stand-in for the AI advice: the same facts the server sends to the AI, written by
 * a template. It never contradicts the decision, like the real one.
 */
export function demoAiText(b: BriefingDto, lang: Lang): string {
  const mk = lang === "mk";
  const order = { poor: 0, fair: 1, good: 2, missing: 3 } as const;
  const weakest = [...b.readiness.factors]
    .filter((f) => f.status !== "missing")
    .sort((x, y) => order[x.status] - order[y.status])[0];
  const first = why(weakest?.status === "good" ? undefined : weakest, lang);
  const workout = b.planEntry?.kind === "workout";
  const how =
    b.advice.verdict === "rest" || !workout
      ? mk
        ? "Денес одмор: 20–30 мин лесна прошетка и истегнување се доволни."
        : "Rest today: a 20–30 min easy walk and some stretching are enough."
      : b.advice.verdict === "as_planned"
        ? mk
          ? "Затопли се 15 мин лесно, главниот дел почни го на долната граница од темпото и забрзај само ако дишењето е мирно."
          : "Warm up for 15 min easy, start the main part at the low end of the pace and speed up only if your breathing is calm."
        : mk
          ? "Држи се до скратената верзија и запри порано ако пулсот остане висок по загревањето."
          : "Keep to the shorter version and stop early if your heart rate stays high after the warm-up.";
  const drink = mk ? "Испиј 500 ml вода пред тренинг." : "Drink 500 ml of water before you start.";
  return `${first} ${how} ${workout && b.advice.verdict !== "rest" ? drink : ""}`.trim();
}
