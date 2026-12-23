import type { LocalDate } from "@activen/domain";
import { and, eq, gte, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { athleteSettings, briefingAi } from "../schema.js";

export interface StoredAiAdvice {
  calendarDate: LocalDate;
  status: "pending" | "ready" | "failed";
  text: string | null;
  model: string | null;
  feedback: -1 | 1 | null;
  createdAt: string;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
}

/**
 * The AI advice of each morning (ADR-0018). `claim` makes the writing at-most-once per athlete
 * and day, even with two API instances; a stale "pending" (a crash mid-way) can be claimed again.
 */
export class BriefingAiRepository {
  constructor(private readonly db: Db) {}

  async get(userId: string, date: LocalDate): Promise<StoredAiAdvice | null> {
    const [row] = await this.db
      .select()
      .from(briefingAi)
      .where(and(eq(briefingAi.userId, userId), eq(briefingAi.calendarDate, date)));
    if (!row) return null;
    return {
      calendarDate: row.calendarDate,
      status: row.status,
      text: row.text,
      model: row.model,
      feedback: row.feedback === 1 || row.feedback === -1 ? row.feedback : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** True when this caller may write the day's advice (no row, or a pending one gone stale). */
  async claim(userId: string, date: LocalDate, staleAfterSeconds = 120): Promise<boolean> {
    const rows = await this.db
      .insert(briefingAi)
      .values({ userId, calendarDate: date, status: "pending" })
      .onConflictDoUpdate({
        target: [briefingAi.userId, briefingAi.calendarDate],
        set: { status: "pending", createdAt: sql`now()` },
        setWhere: sql`${briefingAi.status} = 'pending' and ${briefingAi.createdAt} < now() - make_interval(secs => ${staleAfterSeconds})`,
      })
      .returning({ userId: briefingAi.userId });
    return rows.length > 0;
  }

  async complete(
    userId: string,
    date: LocalDate,
    result: { text: string; model: string } & AiUsage,
  ): Promise<void> {
    await this.db
      .update(briefingAi)
      .set({ status: "ready", ...result })
      .where(and(eq(briefingAi.userId, userId), eq(briefingAi.calendarDate, date)));
  }

  /** The writing failed (the standard advice stays); usage is kept when some was spent. */
  async fail(userId: string, date: LocalDate, usage?: AiUsage & { model: string }): Promise<void> {
    await this.db
      .update(briefingAi)
      .set({ status: "failed", ...(usage ?? {}) })
      .where(and(eq(briefingAi.userId, userId), eq(briefingAi.calendarDate, date)));
  }

  async setFeedback(userId: string, date: LocalDate, feedback: -1 | 1 | null): Promise<boolean> {
    const rows = await this.db
      .update(briefingAi)
      .set({ feedback })
      .where(
        and(
          eq(briefingAi.userId, userId),
          eq(briefingAi.calendarDate, date),
          eq(briefingAi.status, "ready"),
        ),
      )
      .returning({ userId: briefingAi.userId });
    return rows.length > 0;
  }

  /** What was spent since a moment (the budget check). */
  async costSince(since: Date): Promise<number> {
    const [row] = await this.db
      .select({ cost: sql<number>`coalesce(sum(${briefingAi.costMicroUsd}), 0)::int` })
      .from(briefingAi)
      .where(gte(briefingAi.createdAt, since));
    return row?.cost ?? 0;
  }

  /** The operator's view: daily counts and cost of the last 30 days, and the feedback. */
  async stats(now: Date) {
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const days = await this.db
      .select({
        day: sql<string>`to_char(${briefingAi.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`,
        ready: sql<number>`count(*) filter (where ${briefingAi.status} = 'ready')::int`,
        failed: sql<number>`count(*) filter (where ${briefingAi.status} = 'failed')::int`,
        costMicroUsd: sql<number>`coalesce(sum(${briefingAi.costMicroUsd}), 0)::int`,
        inputTokens: sql<number>`coalesce(sum(${briefingAi.inputTokens}), 0)::int`,
        outputTokens: sql<number>`coalesce(sum(${briefingAi.outputTokens}), 0)::int`,
        athletes: sql<number>`count(distinct ${briefingAi.userId})::int`,
      })
      .from(briefingAi)
      .where(gte(briefingAi.createdAt, since))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    const [fb] = await this.db
      .select({
        up: sql<number>`count(*) filter (where ${briefingAi.feedback} = 1)::int`,
        down: sql<number>`count(*) filter (where ${briefingAi.feedback} = -1)::int`,
        athletes: sql<number>`count(distinct ${briefingAi.userId})::int`,
      })
      .from(briefingAi)
      .where(gte(briefingAi.createdAt, since));
    const [consent] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(athleteSettings)
      .where(eq(athleteSettings.aiBriefing, true));
    return {
      days,
      feedback: { up: fb?.up ?? 0, down: fb?.down ?? 0 },
      athletes30: fb?.athletes ?? 0,
      consented: consent?.n ?? 0,
    };
  }
}
