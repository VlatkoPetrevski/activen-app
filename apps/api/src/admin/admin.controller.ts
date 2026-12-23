import {
  adminAi,
  adminOverview,
  adminRevenue,
  type AdminAiDto,
  type AdminOverviewDto,
  type AdminRevenueDto,
} from "@activen/contracts";
import type { Repositories } from "@activen/db";
import { Controller, Get, Inject, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { RequireStepUp, Roles } from "../auth/decorators.js";
import type { BriefingWriter } from "../briefing/briefing-ai.js";
import type { AppConfig } from "../config.js";
import { APP_CONFIG, BRIEFING_WRITER, REPOSITORIES } from "../tokens.js";
import { AdminOriginGuard } from "./admin-origin.guard.js";

/**
 * The operators' dashboard. Admins are the accounts whose email is in `ADMIN_EMAILS` (hosting
 * configuration); the role cannot be taken through the API. Aggregates only (ADR-0015), and
 * only after a recent passkey check (step-up). Answered only to the platform app's origin
 * (`ADMIN_WEB_URL`): it is a separate app, not part of the athlete and coach app.
 */
@ApiTags("admin")
@ApiBearerAuth()
@Roles("admin")
// Platform data: a passkey verified in the last 12 hours, not only a session (ADR-0010).
@RequireStepUp(12 * 3600)
@UseGuards(AdminOriginGuard)
@Controller({ path: "admin", version: "1" })
export class AdminController {
  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(BRIEFING_WRITER) private readonly writer: BriefingWriter | null,
  ) {}

  @Get("overview")
  @ApiOperation({
    summary: "Platform statistics: users, activity, retention, regions, coaches, sources, sync",
  })
  async overview(): Promise<AdminOverviewDto> {
    return adminOverview(await this.repos.adminStats.read());
  }

  @Get("revenue")
  @ApiOperation({
    summary: "Revenue: MRR, ActiveN's share, paying by tier, churn, trials, coaches, countries",
  })
  async revenue(): Promise<AdminRevenueDto> {
    return adminRevenue(await this.repos.billing.revenueStats(new Date()));
  }

  @Get("ai")
  @ApiOperation({ summary: "AI advice in the morning briefing: use, cost, budget, feedback" })
  async ai(): Promise<AdminAiDto> {
    const now = new Date();
    const stats = await this.repos.briefingAi.stats(now);
    return adminAi({
      now: now.toISOString(),
      configured: this.writer !== null,
      model: this.config.ACTIVEN_AI_BRIEFING_MODEL,
      monthlyBudgetUsd: this.config.ACTIVEN_AI_MONTHLY_BUDGET_USD,
      consented: stats.consented,
      athletes30: stats.athletes30,
      days: stats.days,
      feedback: stats.feedback,
    });
  }
}
