import { adminOverview, type AdminOverviewDto } from "@activen/contracts";
import type { Repositories } from "@activen/db";
import { Controller, Get, Inject, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { RequireStepUp, Roles } from "../auth/decorators.js";
import { REPOSITORIES } from "../tokens.js";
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
  constructor(@Inject(REPOSITORIES) private readonly repos: Repositories) {}

  @Get("overview")
  @ApiOperation({
    summary: "Platform statistics: users, activity, retention, regions, coaches, sources, sync",
  })
  async overview(): Promise<AdminOverviewDto> {
    return adminOverview(await this.repos.adminStats.read());
  }
}
