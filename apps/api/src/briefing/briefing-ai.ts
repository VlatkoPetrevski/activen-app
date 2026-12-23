import type { AiAdviceDto, BriefingDto } from "@activen/contracts";
import type { Repositories } from "@activen/db";
import { entitlements, type AthleteSettings } from "@activen/domain";
import {
  briefingText,
  createFormatter,
  createTranslator,
  negotiateLocale,
  type Locale,
} from "@activen/i18n";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { AppConfig } from "../config.js";
import { APP_CONFIG, BRIEFING_WRITER, REPOSITORIES } from "../tokens.js";

/** What one call to the AI returned. */
export interface WrittenAdvice {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** Writes the morning's advice from the facts; throws when it cannot. */
export interface BriefingWriter {
  readonly model: string;
  write(system: string, facts: string): Promise<WrittenAdvice>;
}

export class AiWriteError extends Error {
  constructor(
    message: string,
    readonly usage?: { inputTokens: number; outputTokens: number },
  ) {
    super(message);
    this.name = "AiWriteError";
  }
}

/** Claude via the Messages API (ADR-0018). Only the facts below are sent: no name, no email. */
export class AnthropicBriefingWriter implements BriefingWriter {
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async write(system: string, facts: string): Promise<WrittenAdvice> {
    const res = await this.fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 300,
        system,
        messages: [{ role: "user", content: facts }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new AiWriteError(`AI answered ${res.status}`);
    const body = (await res.json()) as {
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
      model?: string;
    };
    const usage = {
      inputTokens: body.usage?.input_tokens ?? 0,
      outputTokens: body.usage?.output_tokens ?? 0,
    };
    const text = body.content?.find((c) => c.type === "text")?.text ?? "";
    if (!text.trim()) throw new AiWriteError("AI wrote nothing", usage);
    return { text, model: body.model ?? this.model, ...usage };
  }
}

const SYSTEM: Record<Locale, string> = {
  mk: `Ти си искусен тренер за издржливост во апликацијата ActiveN. Пишуваш краток утрински совет за спортист.
Правила:
- Одлуката е веќе донесена (поле "decision"); никогаш не ја менуваш и не ѝ противречиш.
- 2–3 реченици, најмногу 60 зборови, на македонски, обичен текст без наслови, листи, емоџи или поздрав.
- Кажи зошто (со бројките од податоците) и како конкретно да се изведе денешниот тренинг: темпо или зона, загревање, кога да се запре.
- Користи само бројки од податоците; не измислувај.
- Без медицински дијагнози и без дози на суплементи. Ако нешто изгледа загрижувачки (многу висок пулс, многу малку сон неколку дена), советувај одмор и, ако продолжи, лекар.
- Кратенките (km, bpm, HRV, RPE, Z1–Z5) остануваат на англиски.`,
  en: `You are an experienced endurance coach in the ActiveN app, writing a short morning note for an athlete.
Rules:
- The decision is already made (field "decision"); never change or contradict it.
- 2–3 sentences, at most 60 words, in English, plain text: no headings, lists, emoji or greeting.
- Say why (with the numbers given) and how to carry out today's session: pace or zone, warm-up, when to stop.
- Use only numbers from the facts; invent nothing.
- No medical diagnoses and no supplement doses. If something looks worrying (very high heart rate, very little sleep for days), advise rest and, if it goes on, a doctor.`,
};

/** The facts sent to the AI: numbers and the plan, never who the athlete is. */
export function briefingFacts(b: BriefingDto, settings: AthleteSettings, locale: Locale): string {
  const translator = createTranslator(locale);
  const f = createFormatter(translator, settings.unitSystem);
  const text = briefingText(translator, f, b.readiness, b.advice);
  const session = b.planEntry;
  return JSON.stringify(
    {
      date: b.calendarDate,
      readiness: {
        score: b.readiness.score,
        level: b.readiness.level,
        confidence: b.readiness.confidence,
      },
      factors: b.readiness.factors.map((x) => ({
        factor: x.key,
        status: x.status,
        value: x.value,
        baseline: x.baseline,
        unit: x.unit,
        ...(x.quality != null ? { selfRatedSleepQuality1to5: x.quality } : {}),
      })),
      decision: {
        verdict: b.advice.verdict,
        text: text.verdict,
        reason: text.reason,
        change: text.change ?? null,
      },
      session: session
        ? {
            kind: session.kind,
            sport: session.plannedActivityType,
            description: session.description.slice(0, 400),
            plannedDistanceKm: session.plannedDistanceInMeters
              ? Math.round(session.plannedDistanceInMeters / 100) / 10
              : null,
            plannedMinutes: session.plannedDurationInSeconds
              ? Math.round(session.plannedDurationInSeconds / 60)
              : null,
          }
        : null,
      units: settings.unitSystem,
    },
    null,
    0,
  );
}

/** Plain text of at most a few sentences: no markdown, no stray quotes, capped in length. */
export function cleanAdvice(raw: string): string {
  const text = raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_#>`]+/g, "")
    .replace(/^\s*[-•]\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["„“]|["“”]$/g, "")
    .trim();
  if (text.length <= 600) return text;
  const cut = text.slice(0, 600);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 200 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

/**
 * The AI advice of the morning briefing (ADR-0018): for paid athletes who switched it on, for
 * today only, written once per morning and kept; within the monthly budget. Any failure leaves
 * the standard advice, which is always there.
 */
@Injectable()
export class BriefingAiService {
  private readonly log = new Logger(BriefingAiService.name);

  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(BRIEFING_WRITER) private readonly writer: BriefingWriter | null,
  ) {}

  /**
   * The advice for a briefing. `write`: "now" waits for it (the email), "background" starts it
   * and answers "pending" (the app asks again), "never" only reads what was written (the coach,
   * past days).
   */
  async advice(
    b: BriefingDto,
    today: string,
    write: "now" | "background" | "never",
  ): Promise<AiAdviceDto> {
    const none = (status: AiAdviceDto["status"]): AiAdviceDto => ({
      status,
      text: null,
      feedback: null,
    });
    const athleteId = b.athleteId;
    const [settings, subs, stored] = await Promise.all([
      this.repos.settings.get(athleteId),
      this.repos.billing.forUser(athleteId),
      this.repos.briefingAi.get(athleteId, b.calendarDate),
    ]);
    if (stored?.status === "ready" && stored.text)
      return { status: "ready", text: stored.text, feedback: stored.feedback };
    if (!entitlements(subs, new Date().toISOString()).aiBriefing) return none("locked");
    if (!settings.aiBriefing) return none("off");
    if (stored?.status === "failed") return none("unavailable");
    if (write === "never" || b.calendarDate !== today || !this.writer) return none("unavailable");
    if (b.readiness.score === null && !b.planEntry) return none("unavailable");
    if (!(await this.withinBudget())) return none("unavailable");
    if (!(await this.repos.briefingAi.claim(athleteId, b.calendarDate)))
      return none(write === "now" ? "unavailable" : "pending");
    const job = this.write(b, settings);
    if (write === "background") {
      void job;
      return none("pending");
    }
    const done = await job;
    return done ? { status: "ready", text: done, feedback: null } : none("unavailable");
  }

  private async withinBudget(): Promise<boolean> {
    const budget = this.config.ACTIVEN_AI_MONTHLY_BUDGET_USD * 1e6;
    if (budget <= 0) return false;
    const now = new Date();
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return (await this.repos.briefingAi.costSince(month)) < budget;
  }

  private cost(inputTokens: number, outputTokens: number): number {
    return Math.round(
      inputTokens * this.config.ACTIVEN_AI_PRICE_INPUT_PER_MTOK +
        outputTokens * this.config.ACTIVEN_AI_PRICE_OUTPUT_PER_MTOK,
    );
  }

  /** Writes and stores the advice; null (and "failed") when it could not. Never throws. */
  private async write(b: BriefingDto, settings: AthleteSettings): Promise<string | null> {
    const writer = this.writer;
    if (!writer) return null;
    const locale = negotiateLocale({ userPreference: settings.locale });
    try {
      const out = await writer.write(SYSTEM[locale], briefingFacts(b, settings, locale));
      const text = cleanAdvice(out.text);
      if (!text) throw new AiWriteError("empty after cleaning", out);
      await this.repos.briefingAi.complete(b.athleteId, b.calendarDate, {
        text,
        model: out.model,
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
        costMicroUsd: this.cost(out.inputTokens, out.outputTokens),
      });
      return text;
    } catch (err) {
      const usage = err instanceof AiWriteError ? err.usage : undefined;
      this.log.warn(`AI advice failed: ${err instanceof Error ? err.message : String(err)}`);
      await this.repos.briefingAi
        .fail(
          b.athleteId,
          b.calendarDate,
          usage
            ? {
                ...usage,
                model: writer.model,
                costMicroUsd: this.cost(usage.inputTokens, usage.outputTokens),
              }
            : undefined,
        )
        .catch(() => undefined);
      return null;
    }
  }
}
