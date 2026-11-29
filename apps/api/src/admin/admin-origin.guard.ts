import {
  Inject,
  Injectable,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import type { AppConfig } from "../config.js";
import { APP_CONFIG } from "../tokens.js";

/**
 * The platform data is answered only to the platform app's own origin (`ADMIN_WEB_URL`,
 * admin.activen.app). From anywhere else, including the athlete and coach app, the routes do not
 * exist (404). Defence in depth: the admin role and a recent passkey are still required.
 * Without `ADMIN_WEB_URL` (local development) the origin is not checked.
 */
@Injectable()
export class AdminOriginGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.config.ADMIN_WEB_URL;
    if (!allowed) return true;
    const origin = context.switchToHttp().getRequest<Request>().headers.origin;
    if (origin !== new URL(allowed).origin) throw new NotFoundException();
    return true;
  }
}
