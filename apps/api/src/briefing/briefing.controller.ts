import { AiFeedback, BriefingQuery, MorningInput } from "@activen/contracts/requests";
import type { AiAdviceDto, BriefingDto } from "@activen/contracts";
import type { Repositories } from "@activen/db";
import { isLocalDate } from "@activen/domain";
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { z } from "zod";
import type { AuthContext } from "../auth/auth.types.js";
import { CurrentAuth } from "../auth/decorators.js";
import { ApiZodBody, ValidBody, ValidQuery } from "../validation.js";
import { REPOSITORIES } from "../tokens.js";
import { BriefingAiService } from "./briefing-ai.js";
import { BriefingService } from "./briefing.service.js";

/** The signed-in athlete's morning briefing and morning input. */
@ApiTags("briefing")
@ApiBearerAuth()
@Controller({ path: "me", version: "1" })
export class BriefingController {
  constructor(
    @Inject(BriefingService) private readonly briefings: BriefingService,
    @Inject(BriefingAiService) private readonly ai: BriefingAiService,
    @Inject(REPOSITORIES) private readonly repos: Repositories,
  ) {}

  @Get("briefing")
  @ApiOperation({
    summary:
      "Readiness and the advice for today's session (or ?date=), with the AI advice (ADR-0018)",
  })
  @ApiQuery({ name: "date", required: false, example: "2026-11-21" })
  async briefing(
    @CurrentAuth() a: AuthContext,
    @ValidQuery(BriefingQuery) q: z.output<typeof BriefingQuery>,
  ): Promise<BriefingDto> {
    const b = await this.briefings.briefing(a.userId, q.date);
    const today = await this.briefings.today(a.userId);
    return { ...b, ai: await this.ai.advice(b, today, "background") };
  }

  @Get("briefing/ai")
  @ApiOperation({ summary: "Only the AI advice of a morning (asked again while it is pending)" })
  @ApiQuery({ name: "date", required: false, example: "2026-11-21" })
  async aiAdvice(
    @CurrentAuth() a: AuthContext,
    @ValidQuery(BriefingQuery) q: z.output<typeof BriefingQuery>,
  ): Promise<AiAdviceDto> {
    const b = await this.briefings.briefing(a.userId, q.date);
    return this.ai.advice(b, await this.briefings.today(a.userId), "background");
  }

  @Put("briefing/ai/:date/feedback")
  @HttpCode(204)
  @ApiOperation({ summary: "Was the AI advice useful (1), not (−1), or take it back (null)" })
  @ApiZodBody(AiFeedback)
  async aiFeedback(
    @CurrentAuth() a: AuthContext,
    @Param("date") date: string,
    @ValidBody(AiFeedback) body: z.output<typeof AiFeedback>,
  ): Promise<void> {
    if (!isLocalDate(date)) throw new BadRequestException("date must be YYYY-MM-DD");
    if (!(await this.repos.briefingAi.setFeedback(a.userId, date, body.value)))
      throw new NotFoundException("No AI advice for that morning");
  }

  @Put("wellness/:date")
  @ApiOperation({
    summary: "Morning input: measured sleep and resting pulse (both null removes it)",
  })
  @ApiZodBody(MorningInput)
  morningInput(
    @CurrentAuth() a: AuthContext,
    @Param("date") date: string,
    @ValidBody(MorningInput) body: z.output<typeof MorningInput>,
  ): Promise<BriefingDto> {
    if (!isLocalDate(date)) throw new BadRequestException("date must be YYYY-MM-DD");
    return this.briefings.saveMorningInput(a.userId, date, body);
  }
}
