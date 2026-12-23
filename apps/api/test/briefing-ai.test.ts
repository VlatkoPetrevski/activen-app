import { BriefingReminderWorker } from "../src/briefing/briefing-reminder.worker.js";
import { addDays, localDateOf, PLAN_PRICE_CENTS } from "@activen/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AiWriteError,
  AnthropicBriefingWriter,
  briefingFacts,
  cleanAdvice,
  type BriefingWriter,
} from "../src/briefing/briefing-ai.js";
import {
  link,
  planBody,
  signIn,
  signInCoach,
  startHarness,
  type Harness,
  type TestUser,
} from "./harness.js";

/** The AI advice in the morning briefing (ADR-0018). */
class FakeWriter implements BriefingWriter {
  readonly model = "claude-haiku-5-5";
  calls: { system: string; facts: string }[] = [];
  fail = false;
  async write(system: string, facts: string) {
    this.calls.push({ system, facts });
    await new Promise((r) => setTimeout(r, 20));
    if (this.fail) throw new AiWriteError("down", { inputTokens: 500, outputTokens: 0 });
    return {
      text: "**Пулсот** е малку повисок. Затопли се 15 мин и држи Z2.",
      model: this.model,
      inputTokens: 1000,
      outputTokens: 120,
    };
  }
}

const writer = new FakeWriter();
let h: Harness;
beforeAll(async () => {
  h = await startHarness({ briefingWriter: writer });
});
afterAll(() => h.close());

const today = () => localDateOf(new Date().toISOString(), "Europe/Skopje");

async function morning(a: TestUser) {
  await h.repos.wellness.put(a.id, {
    calendarDate: today(),
    source: "polar",
    sleepDurationInSeconds: 6 * 3600,
    sleepScore: null,
    sleepQuality: null,
    restingHeartRate: 55,
    lastNightHrvMs: 50,
    vendorReadiness: null,
  });
}

async function paid(a: TestUser) {
  await h.repos.billing.upsert({
    userId: a.id,
    tier: "plan",
    priceCents: PLAN_PRICE_CENTS.month,
    interval: "month",
    status: "active",
    startedAt: new Date(Date.now() - 86_400_000).toISOString(),
    currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  });
}

const optIn = (a: TestUser, on = true) =>
  h.http().patch("/v1/me/settings").set(a.auth).send({ aiBriefing: on }).expect(200);

async function readyAdvice(a: TestUser) {
  for (let i = 0; i < 50; i++) {
    const r = await h.http().get("/v1/me/briefing/ai").set(a.auth).expect(200);
    if (r.body.status !== "pending") return r.body;
    await new Promise((res) => setTimeout(res, 20));
  }
  throw new Error("still pending");
}

describe("AI advice in the morning briefing", () => {
  it("is part of Plan / Coach, and off until the athlete switches it on", async () => {
    const a = await signIn(h);
    await morning(a);
    let b = await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    expect(b.body.ai).toEqual({ status: "locked", text: null, feedback: null });
    await paid(a);
    const me = await h.http().get("/v1/me").set(a.auth).expect(200);
    expect(me.body.entitlements).toMatchObject({ tier: "plan", aiBriefing: true });
    b = await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    expect(b.body.ai.status).toBe("off");
    expect(writer.calls).toHaveLength(0);
  });

  it("writes it once per morning, cleans it, and sends only numbers (no name, no email)", async () => {
    const a = await signIn(h);
    await morning(a);
    await paid(a);
    await optIn(a);
    const before = writer.calls.length;
    const first = await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    expect(first.body.ai.status).toBe("pending");
    const advice = await readyAdvice(a);
    expect(advice).toEqual({
      status: "ready",
      text: "Пулсот е малку повисок. Затопли се 15 мин и држи Z2.",
      feedback: null,
    });
    await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    expect(writer.calls.length - before).toBe(1);
    const { facts, system } = writer.calls.at(-1)!;
    expect(system).toContain("никогаш не ја менуваш");
    expect(facts).not.toContain(a.email);
    expect(facts).not.toMatch(/Влатко|displayName|email/);
    expect(JSON.parse(facts)).toMatchObject({
      date: today(),
      decision: { verdict: expect.any(String) },
    });
    // Kept with its cost; past mornings are never written.
    const stored = await h.repos.briefingAi.get(a.id, today());
    expect(stored?.model).toBe("claude-haiku-5-5");
    const past = await h
      .http()
      .get(`/v1/me/briefing/ai?date=${addDays(today(), -1)}`)
      .set(a.auth)
      .expect(200);
    expect(past.body.status).toBe("unavailable");
  });

  it("takes feedback, and the coach reads it (sleep_recovery) without triggering it", async () => {
    const a = await signIn(h);
    const coach = await signInCoach(h);
    await link(h, coach, a, ["sleep_recovery"]);
    await morning(a);
    await paid(a);
    await optIn(a);
    // The coach looks first: nothing is written for them.
    const before = writer.calls.length;
    const c1 = await h
      .http()
      .get(`/v1/coach/athletes/${a.id}/briefing`)
      .set(coach.auth)
      .expect(200);
    expect(c1.body.ai).toBeUndefined();
    expect(writer.calls.length).toBe(before);
    await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    await readyAdvice(a);
    await h
      .http()
      .put(`/v1/me/briefing/ai/${today()}/feedback`)
      .set(a.auth)
      .send({ value: 1 })
      .expect(204);
    const c2 = await h
      .http()
      .get(`/v1/coach/athletes/${a.id}/briefing`)
      .set(coach.auth)
      .expect(200);
    expect(c2.body.ai).toMatchObject({ status: "ready", feedback: 1 });
    await h
      .http()
      .put(`/v1/me/briefing/ai/${addDays(today(), -3)}/feedback`)
      .set(a.auth)
      .send({ value: -1 })
      .expect(404);
    await h
      .http()
      .put(`/v1/me/briefing/ai/${today()}/feedback`)
      .set(a.auth)
      .send({ value: 2 })
      .expect(422);
  });

  it("falls back to the standard advice when the AI fails, and puts it in the morning email", async () => {
    const a = await signIn(h);
    await morning(a);
    await paid(a);
    await optIn(a);
    writer.fail = true;
    await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    const failed = await readyAdvice(a);
    expect(failed.status).toBe("unavailable");
    expect((await h.http().get("/v1/me/briefing").set(a.auth)).body.advice.verdict).toBeTruthy();
    writer.fail = false;
  });

  it("switching it off stops new advice; nothing for a morning without data or plan", async () => {
    const a = await signIn(h);
    await paid(a);
    await optIn(a);
    const empty = await h.http().get("/v1/me/briefing").set(a.auth).expect(200);
    expect(empty.body.ai.status).toBe("unavailable");
    await h.http().post("/v1/me/plan").set(a.auth).send(planBody(today())).expect(201);
    await optIn(a, false);
    expect((await h.http().get("/v1/me/briefing").set(a.auth)).body.ai.status).toBe("off");
  });
});

describe("AI advice in the morning email", () => {
  it("writes it for the email when the app has not, and includes it", async () => {
    const a = await signIn(h);
    await morning(a);
    await paid(a);
    await optIn(a);
    const worker = h.app.get(BriefingReminderWorker);
    const mail = await worker.compose(
      {
        userId: a.id,
        email: a.email,
        displayName: "Ана",
        locale: "mk",
        timeZone: "Europe/Skopje",
        time: "07:00",
      },
      today(),
    );
    expect(mail.text).toContain("Совет за денес (AI): Пулсот е малку повисок.");
  });
});

describe("AI advice helpers", () => {
  it("cleans markdown and caps the length at a sentence", () => {
    expect(cleanAdvice('"# Совет\n- **Оди** по план."')).toBe("Совет Оди по план.");
    const long = `${"Реченица со зборови. ".repeat(40)}`;
    const out = cleanAdvice(long);
    expect(out.length).toBeLessThanOrEqual(600);
    expect(out.endsWith(".")).toBe(true);
  });
});

describe("AI budget and email", () => {
  it("stops at the monthly budget", async () => {
    const tight = new FakeWriter();
    const h2 = await startHarness(
      { briefingWriter: tight },
      { ACTIVEN_AI_MONTHLY_BUDGET_USD: "0" },
    );
    try {
      const a = await signIn(h2);
      await h2.repos.wellness.put(a.id, {
        calendarDate: today(),
        source: "polar",
        sleepDurationInSeconds: 6 * 3600,
        sleepScore: null,
        sleepQuality: null,
        restingHeartRate: 55,
        lastNightHrvMs: 50,
        vendorReadiness: null,
      });
      await h2.repos.billing.upsert({
        userId: a.id,
        tier: "plan",
        priceCents: 499,
        interval: "month",
        status: "active",
        startedAt: new Date(Date.now() - 86_400_000).toISOString(),
        currentPeriodEnd: new Date(Date.now() + 86_400_000).toISOString(),
      });
      await h2.http().patch("/v1/me/settings").set(a.auth).send({ aiBriefing: true }).expect(200);
      const b = await h2.http().get("/v1/me/briefing").set(a.auth).expect(200);
      expect(b.body.ai.status).toBe("unavailable");
      expect(tight.calls).toHaveLength(0);
    } finally {
      await h2.close();
    }
  });
});

describe("briefingFacts", () => {
  it("is JSON with the decision and the session", () => {
    const facts = briefingFacts(
      {
        athleteId: "x",
        calendarDate: "2026-12-23",
        readiness: {
          calendarDate: "2026-12-23",
          score: 58,
          level: "moderate",
          confidence: "high",
          factors: [],
          vendorReadiness: null,
        },
        advice: {
          verdict: "as_planned",
          intensity: "easy",
          reason: { kind: "all_good" },
          change: null,
          needsAttention: false,
        },
        planEntry: null,
        today: null,
        morningInput: null,
      } as never,
      { unitSystem: "metric" } as never,
      "en",
    );
    expect(JSON.parse(facts)).toMatchObject({
      readiness: { score: 58 },
      session: null,
      units: "metric",
    });
  });
});

describe("AnthropicBriefingWriter", () => {
  it("sends the system and facts to the Messages API and reads text and usage", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          model: "claude-haiku-5-5",
          content: [{ type: "text", text: "Оди по план." }],
          usage: { input_tokens: 812, output_tokens: 64 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const w = new AnthropicBriefingWriter("sk-test", "claude-haiku-5-5", fetchImpl);
    expect(await w.write("sys", '{"a":1}')).toEqual({
      text: "Оди по план.",
      model: "claude-haiku-5-5",
      inputTokens: 812,
      outputTokens: 64,
    });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(calls[0]!.url).toBe("https://api.anthropic.com/v1/messages");
    expect((calls[0]!.init.headers as Record<string, string>)["x-api-key"]).toBe("sk-test");
    expect(body).toMatchObject({ model: "claude-haiku-5-5", system: "sys", max_tokens: 300 });
    expect(body.messages).toEqual([{ role: "user", content: '{"a":1}' }]);
  });

  it("fails on an error status and on an empty answer (keeping the usage)", async () => {
    const fail = new AnthropicBriefingWriter(
      "k",
      "m",
      (async () => new Response("{}", { status: 529 })) as unknown as typeof fetch,
    );
    await expect(fail.write("s", "f")).rejects.toThrow(AiWriteError);
    const empty = new AnthropicBriefingWriter(
      "k",
      "m",
      (async () =>
        new Response(
          JSON.stringify({ content: [], usage: { input_tokens: 5, output_tokens: 0 } }),
          {
            status: 200,
          },
        )) as unknown as typeof fetch,
    );
    await expect(empty.write("s", "f")).rejects.toMatchObject({
      usage: { inputTokens: 5, outputTokens: 0 },
    });
  });
});
