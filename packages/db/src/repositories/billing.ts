import type { BillingInterval, PaidTier, Subscription, SubscriptionStatus } from "@activen/domain";
import { and, desc, eq, gt, lte, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { ValidationError } from "../errors.js";
import { athleteSettings, subscriptionPayments, subscriptions, users } from "../schema.js";

type Row = typeof subscriptions.$inferSelect;
type PaymentStatus = (typeof subscriptionPayments.$inferSelect)["status"];

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function toDomain(r: Row): Subscription {
  return {
    id: r.id,
    userId: r.userId,
    tier: r.tier,
    coachId: r.coachId,
    priceCents: r.priceCents,
    interval: r.interval,
    status: r.status,
    startedAt: r.startedAt.toISOString(),
    trialEndsAt: iso(r.trialEndsAt),
    currentPeriodEnd: r.currentPeriodEnd.toISOString(),
    canceledAt: iso(r.canceledAt),
  };
}

export interface NewSubscription {
  userId: string;
  tier: PaidTier;
  coachId?: string | null;
  priceCents: number;
  interval: BillingInterval;
  status: SubscriptionStatus;
  startedAt: string;
  trialEndsAt?: string | null;
  currentPeriodEnd: string;
  canceledAt?: string | null;
  provider?: string;
  providerRef?: string | null;
}

/**
 * Subscriptions and their charges (ADR-0016). The payment provider writes them through
 * `upsert` (idempotent by provider and reference); everything else only reads.
 */
export class BillingRepository {
  constructor(private readonly db: Db) {}

  async forUser(userId: string): Promise<Subscription[]> {
    const rows = await this.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.startedAt));
    return rows.map(toDomain);
  }

  async upsert(s: NewSubscription): Promise<Subscription> {
    if ((s.tier === "coach") !== Boolean(s.coachId))
      throw new ValidationError("A Coach subscription names its coach; Plan has none");
    if (s.priceCents < 0) throw new ValidationError("The price cannot be negative");
    const values = {
      userId: s.userId,
      tier: s.tier,
      coachId: s.coachId ?? null,
      priceCents: s.priceCents,
      interval: s.interval,
      status: s.status,
      startedAt: new Date(s.startedAt),
      trialEndsAt: s.trialEndsAt ? new Date(s.trialEndsAt) : null,
      currentPeriodEnd: new Date(s.currentPeriodEnd),
      canceledAt: s.canceledAt ? new Date(s.canceledAt) : null,
      provider: s.provider ?? "manual",
      providerRef: s.providerRef ?? null,
    };
    const [row] = values.providerRef
      ? await this.db
          .insert(subscriptions)
          .values(values)
          .onConflictDoUpdate({
            target: [subscriptions.provider, subscriptions.providerRef],
            set: { ...values, updatedAt: sql`now()` },
          })
          .returning()
      : await this.db.insert(subscriptions).values(values).returning();
    if (!row) throw new Error("insert subscription returned no row");
    return toDomain(row);
  }

  async addPayment(p: {
    subscriptionId: string;
    amountCents: number;
    status: PaymentStatus;
    occurredAt: string;
    providerRef?: string | null;
  }): Promise<void> {
    await this.db
      .insert(subscriptionPayments)
      .values({ ...p, occurredAt: new Date(p.occurredAt), providerRef: p.providerRef ?? null })
      .onConflictDoNothing();
  }

  /**
   * Every subscription with the athlete's time zone (for the country) and the coach's display
   * name, plus the last 30 days of charges: the input of `adminRevenue`.
   */
  async revenueStats(now: Date) {
    const coach = sql<
      string | null
    >`(select ${users.displayName} from ${users} where ${users.id} = ${subscriptions.coachId})`;
    const rows = await this.db
      .select({ s: subscriptions, timeZone: athleteSettings.timeZone, coachName: coach })
      .from(subscriptions)
      .leftJoin(athleteSettings, eq(athleteSettings.userId, subscriptions.userId));
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const payments = await this.db
      .select({
        status: subscriptionPayments.status,
        amountCents: subscriptionPayments.amountCents,
        occurredAt: subscriptionPayments.occurredAt,
      })
      .from(subscriptionPayments)
      .where(
        and(gt(subscriptionPayments.occurredAt, since), lte(subscriptionPayments.occurredAt, now)),
      );
    return {
      now: now.toISOString(),
      subscriptions: rows.map((r) => ({
        ...toDomain(r.s),
        timeZone: r.timeZone,
        coachName: r.coachName,
      })),
      payments: payments.map((p) => ({ ...p, occurredAt: p.occurredAt.toISOString() })),
    };
  }
}
