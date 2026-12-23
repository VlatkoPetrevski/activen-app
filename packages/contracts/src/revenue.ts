/**
 * The operator's revenue figures (ADR-0016, platform tab "Revenue"), from subscriptions and
 * payments. A pure function, so the API and the demo compute the same numbers. Aggregates only:
 * no athlete is named; coaches (who run businesses on the platform) appear by display name, and
 * countries with fewer than MIN_CELL paying athletes fold into "other".
 */
import {
  endsAt,
  isPaying,
  isUsable,
  monthlyCents,
  paidFrom,
  platformFeeCents,
  regionOfTimeZone,
  type Subscription,
} from "@activen/domain";
import { MIN_CELL } from "./admin.js";

export type PaymentStatus = "paid" | "failed" | "refunded" | "disputed";

export interface RevenueRawStats {
  now: string;
  subscriptions: (Subscription & { timeZone: string | null; coachName: string | null })[];
  /** Payments of the last 30 days. */
  payments: { status: PaymentStatus; amountCents: number; occurredAt: string }[];
}

export interface RevenueMonth {
  /** First day of the month. */
  month: string;
  /** MRR at the end of the month (now, for the current one). */
  mrrCents: number;
  /** MRR that started paying in the month, and MRR that ended. */
  newCents: number;
  churnedCents: number;
  /** ActiveN's share of the month's MRR. */
  netCents: number;
  paying: number;
}

export interface AdminRevenueDto {
  generatedAt: string;
  currency: "EUR";
  totals: {
    mrrCents: number;
    arrCents: number;
    /** ActiveN's share: all of Plan, 15 % (at least 3 €) of Coach. */
    netMrrCents: number;
    /** Net as a percent of MRR. */
    takeRate: number | null;
    paying: number;
    payingPlan: number;
    payingCoach: number;
    trialing: number;
    /** MRR per paying athlete. */
    arpuCents: number | null;
    /** Paying 30 days ago that ended since, in percent. */
    churn30: number | null;
    /** Trials that ended in the last 90 days and went on paying, in percent. */
    trialConversion90: number | null;
    /** ARPU ÷ monthly churn (null without churn yet). */
    ltvCents: number | null;
    /** What athletes pay coaches per month, and what goes on to the coaches. */
    coachGmvCents: number;
    coachPayoutCents: number;
  };
  /** Last 12 months, oldest first. */
  months: RevenueMonth[];
  /** Top 10 coaches by monthly revenue. */
  coaches: { name: string; athletes: number; gmvCents: number; feeCents: number }[];
  countries: { country: string | null; paying: number; mrrCents: number }[];
  payments30: {
    paidCents: number;
    paidCount: number;
    failedCount: number;
    refundedCents: number;
    disputedCount: number;
  };
}

const DAY = 86_400_000;
const shift = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY).toISOString();
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

function monthStarts(now: string, count: number): string[] {
  const d = new Date(now);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    out.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString());
  }
  return out;
}

export function adminRevenue(raw: RevenueRawStats): AdminRevenueDto {
  const { now, subscriptions: subs } = raw;
  const paying = subs.filter((s) => isPaying(s, now));
  const sum = (list: readonly Subscription[], f: (s: Subscription) => number) =>
    list.reduce((n, s) => n + f(s), 0);
  const mrr = sum(paying, monthlyCents);
  const net = sum(paying, platformFeeCents);
  const coachSubs = paying.filter((s) => s.tier === "coach");
  const coachGmv = sum(coachSubs, monthlyCents);

  // Churn: paying 30 days ago, ended since.
  const before = shift(now, -30);
  const payingBefore = subs.filter((s) => isPaying(s, before));
  const ended = payingBefore.filter((s) => {
    const end = endsAt(s);
    return end !== null && end > before && end <= now;
  });
  const churn30 = pct(ended.length, payingBefore.length);

  // Trial conversion: trials that ended in the last 90 days, still on (or paid until the end).
  const trials = subs.filter(
    (s) => s.trialEndsAt && s.trialEndsAt > shift(now, -90) && s.trialEndsAt <= now,
  );
  // Converted: not canceled before the trial ended.
  const converted = trials.filter(
    (s) => s.canceledAt === null || s.canceledAt > (s.trialEndsAt ?? ""),
  );

  const arpu = paying.length ? Math.round(mrr / paying.length) : null;
  const monthlyChurn = churn30 === null ? null : churn30 / 100;
  const ltv = arpu !== null && monthlyChurn ? Math.round(arpu / monthlyChurn) : null;

  const starts = monthStarts(now, 12);
  const months: RevenueMonth[] = starts.map((start, i) => {
    const next = starts[i + 1];
    const end = next ?? now;
    const at = end;
    const live = subs.filter((s) => {
      const stop = endsAt(s);
      return paidFrom(s) < at && s.priceCents > 0 && (stop === null || stop >= at);
    });
    const started = subs.filter((s) => {
      const from = paidFrom(s);
      const stop = endsAt(s);
      // A trial canceled before it ended never paid.
      return s.priceCents > 0 && from >= start && from < end && (stop === null || from < stop);
    });
    const stopped = subs.filter((s) => {
      const stop = endsAt(s);
      return s.priceCents > 0 && stop !== null && stop >= start && stop < end && paidFrom(s) < stop;
    });
    return {
      month: start.slice(0, 10),
      mrrCents: sum(live, monthlyCents),
      newCents: sum(started, monthlyCents),
      churnedCents: sum(stopped, monthlyCents),
      netCents: sum(live, platformFeeCents),
      paying: live.length,
    };
  });

  const byCoach = new Map<
    string,
    { name: string; athletes: number; gmvCents: number; feeCents: number }
  >();
  for (const s of coachSubs) {
    if (!s.coachId) continue;
    const c = byCoach.get(s.coachId) ?? {
      name: s.coachName ?? "—",
      athletes: 0,
      gmvCents: 0,
      feeCents: 0,
    };
    c.athletes += 1;
    c.gmvCents += monthlyCents(s);
    c.feeCents += platformFeeCents(s);
    byCoach.set(s.coachId, c);
  }

  const byCountry = new Map<string | null, { paying: number; mrrCents: number }>();
  for (const s of paying) {
    const country = s.timeZone ? regionOfTimeZone(s.timeZone).country : null;
    const c = byCountry.get(country) ?? { paying: 0, mrrCents: 0 };
    c.paying += 1;
    c.mrrCents += monthlyCents(s);
    byCountry.set(country, c);
  }
  const other = { country: null as string | null, paying: 0, mrrCents: 0 };
  const countries: AdminRevenueDto["countries"] = [];
  for (const [country, c] of byCountry) {
    if (country === null || c.paying < MIN_CELL) {
      other.paying += c.paying;
      other.mrrCents += c.mrrCents;
    } else countries.push({ country, ...c });
  }
  countries.sort((a, b) => b.mrrCents - a.mrrCents);
  if (other.paying > 0) countries.push(other);

  const recent = raw.payments.filter((p) => p.occurredAt > before && p.occurredAt <= now);
  const paid = recent.filter((p) => p.status === "paid");

  return {
    generatedAt: now,
    currency: "EUR",
    totals: {
      mrrCents: mrr,
      arrCents: mrr * 12,
      netMrrCents: net,
      takeRate: pct(net, mrr),
      paying: paying.length,
      payingPlan: paying.filter((s) => s.tier === "plan").length,
      payingCoach: coachSubs.length,
      trialing: subs.filter((s) => isUsable(s, now) && paidFrom(s) > now).length,
      arpuCents: arpu,
      churn30,
      trialConversion90: pct(converted.length, trials.length),
      ltvCents: ltv,
      coachGmvCents: coachGmv,
      coachPayoutCents: coachGmv - sum(coachSubs, platformFeeCents),
    },
    months,
    coaches: [...byCoach.values()].sort((a, b) => b.gmvCents - a.gmvCents).slice(0, 10),
    countries,
    payments30: {
      paidCents: paid.reduce((n, p) => n + p.amountCents, 0),
      paidCount: paid.length,
      failedCount: recent.filter((p) => p.status === "failed").length,
      refundedCents: recent
        .filter((p) => p.status === "refunded")
        .reduce((n, p) => n + p.amountCents, 0),
      disputedCount: recent.filter((p) => p.status === "disputed").length,
    },
  };
}

/** The operator's AI tab: use and cost of the AI advice in the morning briefing (ADR-0018). */
export interface AdminAiDto {
  configured: boolean;
  model: string;
  monthlyBudgetUsd: number;
  /** Spent this calendar month (UTC), in USD. */
  spentMonthUsd: number;
  /** Athletes who switched the AI advice on, and who got one in the last 30 days. */
  consented: number;
  athletes30: number;
  /** The last 30 days, oldest first (days without use are zero). */
  days: { day: string; ready: number; failed: number; costUsd: number; tokens: number }[];
  feedback: { up: number; down: number };
  /** Average cost of one written advice, in USD. */
  averageCostUsd: number | null;
}

export interface AiRawStats {
  now: string;
  configured: boolean;
  model: string;
  monthlyBudgetUsd: number;
  consented: number;
  athletes30: number;
  days: {
    day: string;
    ready: number;
    failed: number;
    costMicroUsd: number;
    inputTokens: number;
    outputTokens: number;
  }[];
  feedback: { up: number; down: number };
}

export function adminAi(raw: AiRawStats): AdminAiDto {
  const byDay = new Map(raw.days.map((d) => [d.day, d]));
  const today = Date.parse(raw.now.slice(0, 10));
  const days: AdminAiDto["days"] = [];
  for (let i = 29; i >= 0; i--) {
    const day = new Date(today - i * 86_400_000).toISOString().slice(0, 10);
    const d = byDay.get(day);
    days.push({
      day,
      ready: d?.ready ?? 0,
      failed: d?.failed ?? 0,
      costUsd: (d?.costMicroUsd ?? 0) / 1e6,
      tokens: (d?.inputTokens ?? 0) + (d?.outputTokens ?? 0),
    });
  }
  const month = raw.now.slice(0, 7);
  const spent = raw.days
    .filter((d) => d.day.startsWith(month))
    .reduce((n, d) => n + d.costMicroUsd, 0);
  const ready = raw.days.reduce((n, d) => n + d.ready, 0);
  const cost30 = raw.days.reduce((n, d) => n + d.costMicroUsd, 0);
  return {
    configured: raw.configured,
    model: raw.model,
    monthlyBudgetUsd: raw.monthlyBudgetUsd,
    spentMonthUsd: spent / 1e6,
    consented: raw.consented,
    athletes30: raw.athletes30,
    days,
    feedback: raw.feedback,
    averageCostUsd: ready > 0 ? cost30 / ready / 1e6 : null,
  };
}
