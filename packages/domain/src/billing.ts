/**
 * Subscriptions and what they unlock (ADR-0016). The athlete pays, never the coach:
 * - Free: everything without a training plan.
 * - Plan: own training plan and the AI advice in the morning briefing; ActiveN keeps it all.
 * - Coach: Plan with a coach; the coach sets the price and ActiveN keeps a share.
 * The provider (Stripe) only fills these records; every rule below is checked here once and
 * used by the API, the demo and the operator's revenue figures alike.
 */

export const PAID_TIERS = ["plan", "coach"] as const;
export type PaidTier = (typeof PAID_TIERS)[number];
export type Tier = "free" | PaidTier;

export const SUBSCRIPTION_STATUSES = ["trialing", "active", "past_due", "canceled"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export interface Subscription {
  id: string;
  userId: string;
  tier: PaidTier;
  /** The coach a Coach subscription pays (null for Plan). */
  coachId: string | null;
  /** Price per interval, in euro cents. */
  priceCents: number;
  interval: BillingInterval;
  status: SubscriptionStatus;
  startedAt: string;
  /** End of the free trial (null: no trial). */
  trialEndsAt: string | null;
  /** End of the period already paid; a canceled subscription stays usable until then. */
  currentPeriodEnd: string;
  canceledAt: string | null;
}

/** ActiveN's share of a Coach subscription, and the floor per month (ADR-0016). */
export const COACH_TAKE_RATE = 0.15;
export const COACH_MIN_FEE_CENTS = 300;

/** Plan's list prices in euro cents. */
export const PLAN_PRICE_CENTS: Readonly<Record<BillingInterval, number>> = Object.freeze({
  month: 499,
  year: 4900,
});

/** The price spread over one month (a yearly price counts a twelfth each month). */
export function monthlyCents(s: Pick<Subscription, "priceCents" | "interval">): number {
  return s.interval === "year" ? Math.round(s.priceCents / 12) : s.priceCents;
}

/**
 * ActiveN's share of one month: all of Plan; of Coach 15 %, at least 3 € (never more than the
 * price itself, so a free coaching link costs nobody anything).
 */
export function platformFeeCents(
  s: Pick<Subscription, "tier" | "priceCents" | "interval">,
): number {
  const month = monthlyCents(s);
  if (s.tier === "plan") return month;
  return Math.min(month, Math.max(Math.round(month * COACH_TAKE_RATE), COACH_MIN_FEE_CENTS));
}

/** When the subscription started paying: after the trial (or at once without one). */
export function paidFrom(s: Pick<Subscription, "startedAt" | "trialEndsAt">): string {
  return s.trialEndsAt && s.trialEndsAt > s.startedAt ? s.trialEndsAt : s.startedAt;
}

/** When it stopped counting: a canceled one at the end of the paid period. */
export function endsAt(s: Pick<Subscription, "status" | "currentPeriodEnd" | "canceledAt">) {
  return s.status === "canceled" ? s.currentPeriodEnd : null;
}

/** Usable now: in trial, paid, or paid but the last charge failed (grace), or canceled but paid up. */
export function isUsable(s: Subscription, now: string): boolean {
  if (s.startedAt > now) return false;
  if (s.status === "canceled") return s.currentPeriodEnd > now;
  return true;
}

/** Paying now (MRR): usable and past the trial. */
export function isPaying(s: Subscription, now: string): boolean {
  return isUsable(s, now) && paidFrom(s) <= now && s.priceCents > 0;
}

export interface Entitlements {
  tier: Tier;
  /** An own training plan (Plan or Coach). */
  trainingPlan: boolean;
  /** The AI-written advice in the morning briefing. */
  aiBriefing: boolean;
  /** In a free trial now. */
  trial: boolean;
}

/** What the athlete may use now, from all their subscriptions (Coach wins over Plan). */
export function entitlements(subs: readonly Subscription[], now: string): Entitlements {
  const usable = subs.filter((s) => isUsable(s, now));
  const best = usable.find((s) => s.tier === "coach") ?? usable.find((s) => s.tier === "plan");
  if (!best) return { tier: "free", trainingPlan: false, aiBriefing: false, trial: false };
  return {
    tier: best.tier,
    trainingPlan: true,
    aiBriefing: true,
    trial: paidFrom(best) > now,
  };
}
