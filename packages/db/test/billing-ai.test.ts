import { DEFAULT_ATHLETE_SETTINGS } from "@activen/domain";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ValidationError } from "../src/errors.js";
import { createUser, useDatabase } from "./helpers.js";

const { repos, database } = useDatabase();
const db = () => database().db;

describe("billing", () => {
  it("stores subscriptions idempotently by provider reference and reads them per athlete", async () => {
    const athlete = await createUser(repos());
    const coach = await createUser(repos());
    const base = {
      userId: athlete.id,
      tier: "coach" as const,
      coachId: coach.id,
      priceCents: 4000,
      interval: "month" as const,
      status: "active" as const,
      startedAt: "2026-10-01T00:00:00.000Z",
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
      provider: "stripe",
      providerRef: "sub_1",
    };
    await repos().billing.upsert(base);
    const again = await repos().billing.upsert({ ...base, status: "past_due" });
    expect(await repos().billing.forUser(athlete.id)).toEqual([again]);
    expect(again.status).toBe("past_due");
    await expect(
      repos().billing.upsert({ ...base, coachId: null, providerRef: "sub_2" }),
    ).rejects.toThrow(ValidationError);
    await expect(
      repos().billing.upsert({ ...base, tier: "plan", providerRef: "sub_3" }),
    ).rejects.toThrow(ValidationError);
  });

  it("gives the revenue figures their input: time zone, coach name, last 30 days of charges", async () => {
    const athlete = await createUser(repos());
    const coach = await createUser(repos(), "Тренер Ана");
    await repos().settings.save(athlete.id, {
      ...DEFAULT_ATHLETE_SETTINGS,
      timeZone: "Europe/Berlin",
    });
    const s = await repos().billing.upsert({
      userId: athlete.id,
      tier: "coach",
      coachId: coach.id,
      priceCents: 4000,
      interval: "month",
      status: "active",
      startedAt: "2026-10-01T00:00:00.000Z",
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    });
    await repos().billing.addPayment({
      subscriptionId: s.id,
      amountCents: 4000,
      status: "paid",
      occurredAt: "2026-12-01T00:00:00.000Z",
      providerRef: "in_1",
    });
    await repos().billing.addPayment({
      subscriptionId: s.id,
      amountCents: 4000,
      status: "paid",
      occurredAt: "2026-12-01T00:00:00.000Z",
      providerRef: "in_1",
    });
    await repos().billing.addPayment({
      subscriptionId: s.id,
      amountCents: 4000,
      status: "paid",
      occurredAt: "2026-10-01T00:00:00.000Z",
    });
    const stats = await repos().billing.revenueStats(new Date("2026-12-23T00:00:00.000Z"));
    const mine = stats.subscriptions.find((x) => x.id === s.id);
    expect(mine).toMatchObject({ timeZone: "Europe/Berlin", coachName: "Тренер Ана" });
    expect(stats.payments.filter((p) => p.occurredAt === "2026-12-01T00:00:00.000Z")).toHaveLength(
      1,
    );
    expect(stats.payments.some((p) => p.occurredAt.startsWith("2026-10"))).toBe(false);
  });
});

describe("AI briefing advice", () => {
  it("writes each morning at most once; a stale pending one can be taken over", async () => {
    const u = await createUser(repos());
    expect(await repos().briefingAi.claim(u.id, "2026-12-23")).toBe(true);
    expect(await repos().briefingAi.claim(u.id, "2026-12-23")).toBe(false);
    await db().execute(
      sql`update briefing_ai set created_at = now() - interval '10 minutes' where user_id = ${u.id}`,
    );
    expect(await repos().briefingAi.claim(u.id, "2026-12-23")).toBe(true);
    await repos().briefingAi.complete(u.id, "2026-12-23", {
      text: "Иди по план.",
      model: "claude-haiku-5-5",
      inputTokens: 900,
      outputTokens: 150,
      costMicroUsd: 165,
    });
    expect(await repos().briefingAi.claim(u.id, "2026-12-23")).toBe(false);
    expect(await repos().briefingAi.get(u.id, "2026-12-23")).toMatchObject({
      status: "ready",
      text: "Иди по план.",
      feedback: null,
    });
    expect(await repos().briefingAi.setFeedback(u.id, "2026-12-23", 1)).toBe(true);
    expect((await repos().briefingAi.get(u.id, "2026-12-23"))?.feedback).toBe(1);
    expect(await repos().briefingAi.setFeedback(u.id, "2026-12-22", 1)).toBe(false);
  });

  it("counts cost and usage for the budget and the operator", async () => {
    const u = await createUser(repos());
    await repos().briefingAi.claim(u.id, "2026-12-21");
    await repos().briefingAi.fail(u.id, "2026-12-21", {
      model: "m",
      inputTokens: 10,
      outputTokens: 0,
      costMicroUsd: 1,
    });
    await repos().briefingAi.claim(u.id, "2026-12-22");
    await repos().briefingAi.complete(u.id, "2026-12-22", {
      text: "x",
      model: "m",
      inputTokens: 1000,
      outputTokens: 200,
      costMicroUsd: 200,
    });
    await repos().briefingAi.setFeedback(u.id, "2026-12-22", -1);
    const since = new Date(Date.now() - 60_000);
    expect(await repos().briefingAi.costSince(since)).toBeGreaterThanOrEqual(201);
    const stats = await repos().briefingAi.stats(new Date());
    const today = stats.days.at(-1)!;
    expect(today.ready).toBeGreaterThanOrEqual(1);
    expect(today.failed).toBeGreaterThanOrEqual(1);
    expect(stats.feedback.down).toBeGreaterThanOrEqual(1);
  });

  it("keeps when the athlete agreed, and clears it when switched off", async () => {
    const u = await createUser(repos());
    const consent = async () =>
      (
        await db().execute<{ at: Date | null }>(
          sql`select ai_consent_at as at from athlete_settings where user_id = ${u.id}`,
        )
      ).rows[0]?.at ?? null;
    await repos().settings.save(u.id, { ...DEFAULT_ATHLETE_SETTINGS, aiBriefing: true });
    const first = await consent();
    expect(first).not.toBeNull();
    await repos().settings.save(u.id, {
      ...DEFAULT_ATHLETE_SETTINGS,
      aiBriefing: true,
      sleepNeedMinutes: 450,
    });
    expect(await consent()).toEqual(first);
    await repos().settings.save(u.id, DEFAULT_ATHLETE_SETTINGS);
    expect(await consent()).toBeNull();
  });
});
