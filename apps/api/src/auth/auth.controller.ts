import { AuthError } from "@activen/db";
import {
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  VERSION_NEUTRAL,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { z } from "zod";
import {
  EmailStart,
  EmailVerify,
  IdTokenSignIn,
  LogoutBody,
  PasskeySignIn,
  PasswordForgot,
  PasswordRegister,
  PasswordReset,
  PasswordSignIn,
  RefreshBody,
  SecondStep,
} from "@activen/contracts/requests";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { AppConfig } from "../config.js";
import { APP_CONFIG, TOKEN_SERVICE } from "../tokens.js";
import { ApiZodBody, ValidBody } from "../validation.js";
import {
  AuthService,
  isSecondStep,
  type RefreshResult,
  type SignInOutcome,
} from "./auth.service.js";
import type { AppRequest } from "./auth.types.js";
import { Public } from "./decorators.js";
import type { TokenService } from "./token.service.js";

export const REFRESH_COOKIE = "activen_rt";
const REFRESH_COOKIE_PATH = "/v1/auth";
/** Cookie-based refresh needs this header: a cross-site form cannot set it (CSRF defence). */
export const CSRF_HEADER = "x-requested-with";
export const CSRF_VALUE = "activen";

const userAgent = (req: AppRequest) => req.headers["user-agent"] ?? null;

@ApiTags("auth")
@Public()
@Controller({ path: "auth", version: "1" })
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get("providers")
  @ApiOperation({ summary: "Sign-in methods enabled on this server" })
  providers() {
    return this.auth.providers();
  }

  @Post("google")
  @HttpCode(200)
  @ApiOperation({ summary: "Sign in with a Google ID token" })
  @ApiZodBody(IdTokenSignIn)
  async google(
    @ValidBody(IdTokenSignIn) body: z.output<typeof IdTokenSignIn>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      await this.auth.signInWithIdToken("google", body, userAgent(req)),
      body.client,
      res,
    );
  }

  @Post("apple")
  @HttpCode(200)
  @ApiOperation({ summary: "Sign in with an Apple identity token" })
  @ApiZodBody(IdTokenSignIn)
  async apple(
    @ValidBody(IdTokenSignIn) body: z.output<typeof IdTokenSignIn>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      await this.auth.signInWithIdToken("apple", body, userAgent(req)),
      body.client,
      res,
    );
  }

  @Post("email/start")
  @HttpCode(202)
  @ApiOperation({
    summary: "Email a one-time sign-in link (same answer whether or not the account exists)",
  })
  @ApiZodBody(EmailStart)
  async emailStart(
    @ValidBody(EmailStart) body: z.output<typeof EmailStart>,
    @Headers("accept-language") acceptLanguage?: string,
  ) {
    await this.auth.sendEmailLink(body.email, { locale: body.locale, acceptLanguage });
    return { status: "sent" };
  }

  @Post("email/verify")
  @HttpCode(200)
  @ApiOperation({ summary: "Sign in with the token from the emailed link" })
  @ApiZodBody(EmailVerify)
  async emailVerify(
    @ValidBody(EmailVerify) body: z.output<typeof EmailVerify>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      await this.auth.signInWithEmailToken(body.token, userAgent(req)),
      body.client,
      res,
    );
  }

  @Post("password")
  @HttpCode(200)
  @ApiOperation({
    summary: "Sign in with email and password (every failure: 401 invalid_credentials)",
  })
  @ApiZodBody(PasswordSignIn)
  async password(
    @ValidBody(PasswordSignIn) body: z.output<typeof PasswordSignIn>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.signInWithPassword(body, userAgent(req)), body.client, res);
  }

  @Post("password/register")
  @HttpCode(202)
  @ApiOperation({
    summary:
      "Sign up with email and password; the account opens from the emailed link (same answer whether or not the address is taken)",
  })
  @ApiZodBody(PasswordRegister)
  async register(
    @ValidBody(PasswordRegister) body: z.output<typeof PasswordRegister>,
    @Headers("accept-language") acceptLanguage?: string,
  ) {
    await this.auth.register(body, acceptLanguage);
    return { status: "sent" };
  }

  @Post("password/confirm")
  @HttpCode(200)
  @ApiOperation({ summary: "Open the account from the emailed sign-up link and sign in" })
  @ApiZodBody(EmailVerify)
  async confirm(
    @ValidBody(EmailVerify) body: z.output<typeof EmailVerify>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      await this.auth.confirmRegistration(body.token, userAgent(req)),
      body.client,
      res,
    );
  }

  @Post("password/forgot")
  @HttpCode(202)
  @ApiOperation({ summary: "Email a link to set a new password (same answer for any address)" })
  @ApiZodBody(PasswordForgot)
  async forgot(
    @ValidBody(PasswordForgot) body: z.output<typeof PasswordForgot>,
    @Headers("accept-language") acceptLanguage?: string,
  ) {
    await this.auth.sendPasswordReset(body.email, {
      ...(body.locale ? { locale: body.locale } : {}),
      ...(acceptLanguage ? { acceptLanguage } : {}),
    });
    return { status: "sent" };
  }

  @Post("password/reset")
  @HttpCode(200)
  @ApiOperation({
    summary: "Set a new password from the emailed link; signs out every device, signs this one in",
  })
  @ApiZodBody(PasswordReset)
  async reset(
    @ValidBody(PasswordReset) body: z.output<typeof PasswordReset>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.resetPassword(body, userAgent(req)), body.client, res);
  }

  @Post("passkey/options")
  @HttpCode(200)
  @ApiOperation({ summary: "Challenge for signing in with a passkey (WebAuthn, usernameless)" })
  passkeyOptions() {
    return this.auth.passkeyOptions();
  }

  @Post("passkey")
  @HttpCode(200)
  @ApiOperation({ summary: "Sign in with a passkey" })
  @ApiZodBody(PasskeySignIn)
  async passkey(
    @ValidBody(PasskeySignIn) body: z.output<typeof PasskeySignIn>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      await this.auth.signInWithPasskey(
        body.challengeId,
        body.response as unknown as AuthenticationResponseJSON,
        userAgent(req),
      ),
      body.client,
      res,
    );
  }

  @Post("passkey/second-step")
  @HttpCode(200)
  @ApiOperation({ summary: "Finish a two-step sign-in with the account's passkey" })
  @ApiZodBody(SecondStep)
  async secondStep(
    @ValidBody(SecondStep) body: z.output<typeof SecondStep>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      await this.auth.completeSecondStep(
        body.mfaToken,
        body.response as unknown as AuthenticationResponseJSON,
        userAgent(req),
      ),
      body.client,
      res,
    );
  }

  @Post("refresh")
  @HttpCode(200)
  @ApiOperation({ summary: "New access token; the refresh token rotates" })
  @ApiZodBody(RefreshBody)
  async refresh(
    @ValidBody(RefreshBody) body: z.output<typeof RefreshBody>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = this.refreshTokenFrom(body.refreshToken, req);
    try {
      return this.respond(await this.auth.refresh(token), body.client, res);
    } catch (e) {
      if (e instanceof AuthError) this.clearCookie(res);
      throw e;
    }
  }

  @Post("logout")
  @HttpCode(204)
  @ApiOperation({ summary: "Sign out this device" })
  @ApiZodBody(LogoutBody)
  async logout(
    @ValidBody(LogoutBody) body: z.output<typeof LogoutBody>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token =
      body.refreshToken ?? (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (token) {
      if (!body.refreshToken) this.requireCsrfHeader(req);
      await this.auth.signOut(token);
    }
    this.clearCookie(res);
  }

  private refreshTokenFrom(fromBody: string | undefined, req: AppRequest): string {
    if (fromBody) return fromBody;
    const cookie = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (!cookie) throw new AuthError("invalid");
    this.requireCsrfHeader(req);
    return cookie;
  }

  private requireCsrfHeader(req: AppRequest): void {
    if (req.headers[CSRF_HEADER] !== CSRF_VALUE)
      throw new ForbiddenException(`Missing ${CSRF_HEADER} header`);
  }

  private respond(
    result: SignInOutcome | RefreshResult,
    clientKind: "web" | "native",
    res: Response,
  ) {
    // Second step pending: no tokens and no cookie yet.
    if (isSecondStep(result)) return result;
    const { refreshToken, ...rest } = result;
    const body = { tokenType: "Bearer", ...rest };
    if (clientKind === "native") return { ...body, refreshToken };
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: this.config.COOKIE_SECURE,
      sameSite: "strict",
      path: REFRESH_COOKIE_PATH,
      expires: result.refreshExpiresAt,
    });
    return body;
  }

  private clearCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, {
      httpOnly: true,
      secure: this.config.COOKIE_SECURE,
      sameSite: "strict",
      path: REFRESH_COOKIE_PATH,
    });
  }
}

/** Public signing keys of ActiveN access tokens (RFC 7517). */
@ApiTags("auth")
@Public()
@Controller({ path: ".well-known", version: VERSION_NEUTRAL })
export class WellKnownController {
  constructor(@Inject(TOKEN_SERVICE) private readonly tokens: TokenService) {}

  @Get("jwks.json")
  @ApiOperation({ summary: "JSON Web Key Set for verifying access tokens" })
  jwks() {
    return this.tokens.jwks();
  }
}
