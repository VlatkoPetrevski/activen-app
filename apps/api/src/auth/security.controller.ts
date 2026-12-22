import {
  PasskeyCreate,
  PasskeyRename,
  PasswordChange,
  SecurityPut,
  StepUp,
} from "@activen/contracts/requests";
import type { PasskeyDto, SecurityDto, SecurityEventDto } from "@activen/contracts";
import type { PasskeyRow, Repositories } from "@activen/db";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import type { z } from "zod";
import { REPOSITORIES } from "../tokens.js";
import { ApiZodBody, ValidBody } from "../validation.js";
import { ageSeconds, StepUpRequiredError, type AuthContext } from "./auth.types.js";
import { CurrentAuth } from "./decorators.js";
import { AuthService } from "./auth.service.js";
import { PasskeyService } from "./passkeys.service.js";

/** Sensitive changes need proof from the last 10 minutes (sudo mode). */
const RECENT_SECONDS = 600;

const passkeyDto = (p: PasskeyRow): PasskeyDto => ({
  id: p.id,
  name: p.name,
  createdAt: p.createdAt.toISOString(),
  lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
  synced: p.backedUp,
});

/**
 * The person's own sign-in security: passkeys, two-step sign-in, step-up and the security log.
 * Adding a passkey needs a fresh sign-in (or a passkey check); removing one, turning two-step
 * off and admin pages need a passkey check, so a stolen session cannot weaken the account.
 */
@ApiTags("me")
@ApiBearerAuth()
@Controller({ path: "me", version: "1" })
export class SecurityController {
  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(PasskeyService) private readonly passkeys: PasskeyService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @Post("password")
  @HttpCode(204)
  @ApiOperation({
    summary:
      "Change the password (give the current one) or set one (needs a recent sign-in); signs out other devices",
  })
  @ApiZodBody(PasswordChange)
  async changePassword(
    @CurrentAuth() a: AuthContext,
    @ValidBody(PasswordChange) body: z.output<typeof PasswordChange>,
  ): Promise<void> {
    if (!(await this.auth.hasPassword(a.userId))) await this.requireRecent(a, false);
    await this.auth.changePassword(a.userId, a.sessionId, body);
  }

  /** A passkey check in the last 10 minutes; without passkeys, a sign-in in the last 10 minutes. */
  private async requireRecent(a: AuthContext, needPasskey: boolean): Promise<void> {
    if (ageSeconds(a.verifiedAt) <= RECENT_SECONDS) return;
    const hasPasskeys = (await this.repos.security.passkeys(a.userId)).length > 0;
    if (needPasskey || hasPasskeys) throw new StepUpRequiredError("step_up_required");
    if (ageSeconds(a.sessionCreatedAt) > RECENT_SECONDS)
      throw new StepUpRequiredError("reauth_required");
  }

  @Get("security")
  @ApiOperation({ summary: "Passkeys, two-step sign-in, this session and recent security events" })
  async security(@CurrentAuth() a: AuthContext): Promise<SecurityDto> {
    const [passkeys, requirePasskey, session, events] = await Promise.all([
      this.repos.security.passkeys(a.userId),
      this.repos.security.requirePasskey(a.userId),
      this.repos.sessions.state(a.sessionId),
      this.repos.security.events(a.userId),
    ]);
    return {
      passkeys: passkeys.map(passkeyDto),
      requirePasskey,
      session: {
        amr: session?.amr ?? [],
        createdAt: (session?.createdAt ?? a.sessionCreatedAt).toISOString(),
        verifiedAt: session?.verifiedAt?.toISOString() ?? null,
      },
      events: events.map((e) => ({
        action: e.action as SecurityEventDto["action"],
        details: e.details as SecurityEventDto["details"],
        at: e.at.toISOString(),
      })),
    };
  }

  @Post("passkeys/options")
  @HttpCode(200)
  @ApiOperation({ summary: "Challenge for creating a passkey (needs a recent sign-in)" })
  async passkeyOptions(@CurrentAuth() a: AuthContext) {
    await this.requireRecent(a, false);
    return this.passkeys.registrationOptions(await this.repos.users.get(a.userId));
  }

  @Post("passkeys")
  @ApiOperation({ summary: "Save a new passkey" })
  @ApiZodBody(PasskeyCreate)
  async addPasskey(
    @CurrentAuth() a: AuthContext,
    @ValidBody(PasskeyCreate) body: z.output<typeof PasskeyCreate>,
  ): Promise<PasskeyDto> {
    await this.requireRecent(a, false);
    const passkey = await this.passkeys.register(
      a.userId,
      body.challengeId,
      body.response as unknown as RegistrationResponseJSON,
      body.name,
    );
    // The new passkey was just used (with biometrics or PIN): this session is verified.
    await this.repos.sessions.markVerified(a.userId, a.sessionId);
    await this.repos.security.record(a.userId, "passkey_added", { name: passkey.name });
    return passkeyDto(passkey);
  }

  @Patch("passkeys/:id")
  @HttpCode(204)
  @ApiOperation({ summary: "Rename a passkey" })
  @ApiZodBody(PasskeyRename)
  async renamePasskey(
    @CurrentAuth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @ValidBody(PasskeyRename) body: z.output<typeof PasskeyRename>,
  ): Promise<void> {
    await this.repos.security.renamePasskey(a.userId, id, body.name);
  }

  @Delete("passkeys/:id")
  @HttpCode(204)
  @ApiOperation({ summary: "Remove a passkey (needs a passkey check in the last 10 minutes)" })
  async removePasskey(
    @CurrentAuth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.requireRecent(a, true);
    const name = (await this.repos.security.passkeys(a.userId)).find((p) => p.id === id)?.name;
    await this.repos.security.removePasskey(a.userId, id);
    await this.repos.security.record(a.userId, "passkey_removed", { name: name ?? null });
  }

  @Put("security")
  @HttpCode(204)
  @ApiOperation({
    summary: "Turn two-step sign-in (passkey after Google, Apple or email) on or off",
  })
  @ApiZodBody(SecurityPut)
  async putSecurity(
    @CurrentAuth() a: AuthContext,
    @ValidBody(SecurityPut) body: z.output<typeof SecurityPut>,
  ): Promise<void> {
    await this.requireRecent(a, true);
    await this.repos.security.setRequirePasskey(a.userId, body.requirePasskey);
    await this.repos.security.record(
      a.userId,
      body.requirePasskey ? "require_passkey_on" : "require_passkey_off",
    );
  }

  @Post("step-up/options")
  @HttpCode(200)
  @ApiOperation({ summary: "Challenge for confirming it is you with a passkey" })
  stepUpOptions(@CurrentAuth() a: AuthContext) {
    return this.passkeys.authenticationOptions("step_up", { userId: a.userId });
  }

  @Post("step-up")
  @HttpCode(200)
  @ApiOperation({ summary: "Confirm with a passkey: sensitive actions are open for a while" })
  @ApiZodBody(StepUp)
  async stepUp(
    @CurrentAuth() a: AuthContext,
    @ValidBody(StepUp) body: z.output<typeof StepUp>,
  ): Promise<{ verifiedAt: string }> {
    const challenge = await this.repos.security.consumeChallenge(
      { id: body.challengeId },
      "step_up",
    );
    await this.passkeys.verify(
      { challenge: challenge.challenge, userId: a.userId },
      body.response as unknown as AuthenticationResponseJSON,
    );
    await this.repos.sessions.markVerified(a.userId, a.sessionId);
    return { verifiedAt: new Date().toISOString() };
  }
}
