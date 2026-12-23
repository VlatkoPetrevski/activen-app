import type { Subscription } from "@activen/domain";
import { describe, expect, it } from "vitest";
import { adminRevenue, type RevenueRawStats } from "../src/revenue.js";

const NOW = "2026-12-23T10:00:00.000Z";
let n = 0;
type Row = RevenueRawStats["subscriptions"][number];
const sub = (
  over: Partial<Subscription & { timeZone: string | null; coachName: string | null }>,
): Row => ({
  id: `s${++n}`,
  userId: `u${n}`,
  tier: "plan",
  coachId: null,
  priceCents: 499,
  interval: "month",
  status: "active",
  startedAt: "2026-09-10T00:00:00.000Z",
  trialEndsAt: null,
  currentPeriodEnd: "2027-01-10T00:00:00.000Z",
  canceledAt: null,
  timeZone: "Europe/Skopje",
  coachName: null,
  ...over,
});

describe("adminRevenue", () => {
  const subs: Row[] = [
    sub({}),
    sub({ interval: "year", priceCents: 4900 }),
    sub({ tier: "coach", coachId: "c1", coachName: "Ана", priceCents: 4000 }),
    sub({
      tier: "coach",
      coachId: "c1",
      coachName: "Ана",
      priceCents: 1500,
      timeZone: "Europe/Berlin",
    }),
    sub({ tier: "coach", coachId: "c2", coachName: "Марко", priceCents: 0 }),
    // In trial now.
    sub({ startedAt: "2026-12-20T00:00:00.000Z", trialEndsAt: "2027-01-03T00:00:00.000Z" }),
    // Ended two weeks ago (churn), after a trial that converted in November.
    sub({
      startedAt: "2026-10-20T00:00:00.000Z",
      trialEndsAt: "2026-11-03T00:00:00.000Z",
      status: "canceled",
      canceledAt: "2026-11-20T00:00:00.000Z",
      currentPeriodEnd: "2026-12-03T00:00:00.000Z",
    }),
    // A trial canceled before paying.
    sub({
      startedAt: "2026-11-01T00:00:00.000Z",
      trialEndsAt: "2026-11-15T00:00:00.000Z",
      status: "canceled",
      canceledAt: "2026-11-10T00:00:00.000Z",
      currentPeriodEnd: "2026-11-15T00:00:00.000Z",
    }),
  ];
  const r = adminRevenue({
    now: NOW,
    subscriptions: subs,
    payments: [
      { status: "paid", amountCents: 499, occurredAt: "2026-12-10T00:00:00.000Z" },
      { status: "paid", amountCents: 4000, occurredAt: "2026-12-10T00:00:00.000Z" },
      { status: "failed", amountCents: 1500, occurredAt: "2026-12-12T00:00:00.000Z" },
      { status: "refunded", amountCents: 499, occurredAt: "2026-12-15T00:00:00.000Z" },
      { status: "paid", amountCents: 999, occurredAt: "2026-10-01T00:00:00.000Z" },
    ],
  });

  it("adds up MRR, ActiveN's share and the coaches' part", () => {
    // 499 + 4900/12 (408) + 4000 + 1500 = 6407
    expect(r.totals).toMatchObject({
      mrrCents: 6407,
      arrCents: 6407 * 12,
      netMrrCents: 499 + 408 + 600 + 300,
      paying: 4,
      payingPlan: 2,
      payingCoach: 2,
      trialing: 1,
      arpuCents: 1602,
      coachGmvCents: 5500,
      coachPayoutCents: 5500 - 900,
    });
    expect(r.totals.takeRate).toBe(28.2);
  });

  it("measures churn, trial conversion and LTV", () => {
    expect(r.totals.churn30).toBe(20); // 1 of the 5 paying 30 days ago
    expect(r.totals.trialConversion90).toBe(50);
    expect(r.totals.ltvCents).toBe(8010);
  });

  it("moves MRR month by month", () => {
    expect(r.months).toHaveLength(12);
    const [nov, dec] = r.months.slice(-2);
    expect(nov).toMatchObject({ month: "2026-11-01", newCents: 499, churnedCents: 0 });
    expect(dec).toMatchObject({ month: "2026-12-01", mrrCents: 6407, churnedCents: 499 });
    expect(r.months[0]).toMatchObject({ month: "2026-01-01", mrrCents: 0 });
  });

  it("names coaches by revenue and folds small countries", () => {
    expect(r.coaches).toEqual([{ name: "Ана", athletes: 2, gmvCents: 5500, feeCents: 900 }]);
    expect(r.countries).toEqual([
      { country: "MK", paying: 3, mrrCents: 4907 },
      { country: null, paying: 1, mrrCents: 1500 },
    ]);
  });

  it("counts the last 30 days of payments", () => {
    expect(r.payments30).toEqual({
      paidCents: 4499,
      paidCount: 2,
      failedCount: 1,
      refundedCents: 499,
      disputedCount: 0,
    });
  });
});

describe("adminAi", () => {
  it("fills 30 days, adds the month's cost and averages per advice", async () => {
    const { adminAi } = await import("../src/revenue.js");
    const r = adminAi({
      now: "2026-12-23T10:00:00.000Z",
      configured: true,
      model: "claude-haiku-5-5",
      monthlyBudgetUsd: 20,
      consented: 12,
      athletes30: 9,
      days: [
        {
          day: "2026-11-30",
          ready: 2,
          failed: 0,
          costMicroUsd: 400,
          inputTokens: 2000,
          outputTokens: 400,
        },
        {
          day: "2026-12-22",
          ready: 3,
          failed: 1,
          costMicroUsd: 650,
          inputTokens: 3000,
          outputTokens: 600,
        },
      ],
      feedback: { up: 4, down: 1 },
    });
    expect(r.days).toHaveLength(30);
    expect(r.days.at(-1)).toEqual({
      day: "2026-12-23",
      ready: 0,
      failed: 0,
      costUsd: 0,
      tokens: 0,
    });
    expect(r.days.at(-2)).toMatchObject({ ready: 3, failed: 1, tokens: 3600 });
    expect(r.spentMonthUsd).toBeCloseTo(0.00065);
    expect(r.averageCostUsd).toBeCloseTo(0.00021);
  });
});
