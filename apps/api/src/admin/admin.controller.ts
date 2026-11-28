import { adminOverview, type AdminOverviewDto } from "@activen/contracts";
import type { Repositories } from "@activen/db";
import { Controller, Get, Inject } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Roles } from "../auth/decorators.js";
import { REPOSITORIES } from "../tokens.js";

/**
 * The operators' dashboard. Admins are the accounts whose email is in `ADMIN_EMAILS` (hosting
 * configuration); the role cannot be taken through the API. Aggregates only (ADR-0015).
 */
@ApiTags("admin")
@ApiBearerAuth()
@Roles("admin")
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
