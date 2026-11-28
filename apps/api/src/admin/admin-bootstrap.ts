import type { Repositories } from "@activen/db";
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { AppConfig } from "../config.js";
import { APP_CONFIG, REPOSITORIES } from "../tokens.js";

/**
 * At startup the admin role follows `ADMIN_EMAILS` exactly (granted and taken away). A database
 * that is not up yet does not stop the API: sign-in grants the role too, and the next start syncs.
 */
@Injectable()
export class AdminBootstrap implements OnApplicationBootstrap {
  private readonly log = new Logger(AdminBootstrap.name);

  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const admins = await this.repos.adminStats.syncAdmins(this.config.ADMIN_EMAILS);
      this.log.log(`Admin accounts: ${admins}`);
    } catch (e) {
      this.log.warn(`Admin roles not synced at startup: ${(e as Error).message}`);
    }
  }
}
