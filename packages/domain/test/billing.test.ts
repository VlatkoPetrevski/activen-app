import { describe, expect, it } from "vitest";
import {
  entitlements,
  isPaying,
  monthlyCents,
  paidFrom,
  platformFeeCents,
  type Subscription,
} from "../src/index.js";

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: "s1",
  userId: "u1",
  tier: "plan",
  coachId: null,
  priceCents: 499,
  interval: "month",
  status: "active",
  startedAt: "2026-10-01T00:00:00Z",
  trialEndsAt: null,
  currentPeriodEnd: "2027-01-01T00:00:00Z",
  canceledAt: null,
  ...over,
});
const NOW = "2026-12-23T10:00:00Z";

describe("billing", () => {
  it("spreads a yearly price over the months", () => {
    expect(monthlyCents(sub({ priceCents: 4900, interval: "year" }))).toBe(408);
  });

  it("keeps all of Plan, and 15 % of Coach with a 3 € floor (never more than the price)", () => {
    expect(platformFeeCents(sub())).toBe(499);
    expect(platformFeeCents(sub({ tier: "coach", priceCents: 4000 }))).toBe(600);
    expect(platformFeeCents(sub({ tier: "coach", priceCents: 1500 }))).toBe(300);
    expect(platformFeeCents(sub({ tier: "coach", priceCents: 200 }))).toBe(200);
    expect(platformFeeCents(sub({ tier: "coach", priceCents: 0 }))).toBe(0);
  });

  it("pays from the end of the trial", () => {
    const trial = sub({ trialEndsAt: "2026-12-30T00:00:00Z", startedAt: "2026-12-16T00:00:00Z" });
    expect(paidFrom(trial)).toBe("2026-12-30T00:00:00Z");
    expect(isPaying(trial, NOW)).toBe(false);
    expect(isPaying(sub(), NOW)).toBe(true);
  });

  it("unlocks the plan and the AI advice; Coach wins; a canceled one lasts the paid period", () => {
    expect(entitlements([], NOW)).toEqual({
      tier: "free",
      trainingPlan: false,
      aiBriefing: false,
      trial: false,
    });
    expect(entitlements([sub(), sub({ id: "s2", tier: "coach", coachId: "c" })], NOW).tier).toBe(
      "coach",
    );
    const canceled = sub({ status: "canceled", canceledAt: "2026-12-10T00:00:00Z" });
    expect(entitlements([canceled], NOW).aiBriefing).toBe(true);
    expect(entitlements([canceled], "2027-01-02T00:00:00Z").tier).toBe("free");
    expect(entitlements([sub({ status: "past_due" })], NOW).tier).toBe("plan");
    const trial = sub({ trialEndsAt: "2026-12-30T00:00:00Z" });
    expect(entitlements([trial], NOW)).toMatchObject({ tier: "plan", trial: true });
    expect(entitlements([sub({ startedAt: "2027-01-05T00:00:00Z" })], NOW).tier).toBe("free");
  });
});
