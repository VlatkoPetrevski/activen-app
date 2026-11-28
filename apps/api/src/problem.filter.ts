import {
  AccountExistsError,
  AuthError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@activen/db";
import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { StepUpRequiredError } from "./auth/auth.types.js";

/** RFC 9457 problem details for every error; internal errors never leak their message. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger("ProblemFilter");

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    const { status, title, detail, extra } = this.describe(exception);
    if (status === 401) res.setHeader("WWW-Authenticate", 'Bearer realm="activen"');
    if (status >= 500)
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res
      .status(status)
      .type("application/problem+json")
      .json({ type: "about:blank", title, status, detail, instance: req.originalUrl, ...extra });
  }

  private describe(e: unknown): { status: number; title: string; detail?: string; extra?: object } {
    if (e instanceof AuthError)
      return { status: 401, title: "Unauthorized", detail: e.message, extra: { code: e.reason } };
    if (e instanceof AccountExistsError)
      return {
        status: 409,
        title: "Conflict",
        detail: e.message,
        extra: { code: "account_exists", providers: e.providers },
      };
    if (e instanceof StepUpRequiredError)
      return { status: 403, title: "Forbidden", detail: e.message, extra: { code: e.code } };
    if (e instanceof NotFoundError) return { status: 404, title: "Not Found", detail: e.message };
    if (e instanceof ConflictError) return { status: 409, title: "Conflict", detail: e.message };
    if (e instanceof ValidationError)
      return {
        status: 422,
        title: "Unprocessable Entity",
        detail: e.message,
        extra: { errors: e.details },
      };
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const body = e.getResponse();
      const detail = typeof body === "string" ? body : (body as { message?: unknown }).message;
      return {
        status,
        title: HttpStatus[status]?.replace(/_/g, " ") ?? "Error",
        ...(detail !== undefined
          ? { detail: Array.isArray(detail) ? detail.join("; ") : String(detail) }
          : {}),
      };
    }
    return { status: 500, title: "Internal Server Error", detail: "Unexpected error" };
  }
}
