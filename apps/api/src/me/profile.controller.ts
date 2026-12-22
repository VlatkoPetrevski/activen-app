import type { ProfileDto } from "@activen/contracts";
import { ProfilePatch } from "@activen/contracts/requests";
import type { Repositories } from "@activen/db";
import { pickSourced, type PersonalProfile } from "@activen/domain";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Patch,
  Put,
  Res,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createHash } from "node:crypto";
import type { Response } from "express";
import type { z } from "zod";
import { AuthService } from "../auth/auth.service.js";
import type { AuthContext } from "../auth/auth.types.js";
import { CurrentAuth } from "../auth/decorators.js";
import type { FileStore } from "../imports/file-store.js";
import { FILE_STORE, REPOSITORIES } from "../tokens.js";
import { ApiZodBody, ValidBody } from "../validation.js";
import { cleanWebp, InvalidImageError, MAX_AVATAR_BYTES } from "./webp.js";

interface MulterFile {
  buffer: Buffer;
  size: number;
}

/** The avatar version the web app puts in its cache key: the file name's hash part. */
const avatarVersion = (key: string | null) => key?.split("/")[1]?.slice(0, 16) ?? null;

/**
 * Profile › personal data and photo. Values entered here win; empty fields show what a connected
 * app reports (Polar user info…), labelled with its source, until the athlete overrides them.
 */
@ApiTags("me")
@ApiBearerAuth()
@Controller({ path: "me", version: "1" })
export class ProfileController {
  constructor(
    @Inject(REPOSITORIES) private readonly repos: Repositories,
    @Inject(FILE_STORE) private readonly files: FileStore,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  private async view(userId: string): Promise<ProfileDto> {
    const [own, vendors, settings, hasPassword] = await Promise.all([
      this.repos.profiles.get(userId),
      this.repos.profiles.vendorProfiles(userId),
      this.repos.settings.get(userId),
      this.auth.hasPassword(userId),
    ]);
    const pick = <T>(value: T | null, get: (v: (typeof vendors)[number]) => T | null) =>
      pickSourced(value, vendors, settings.sourcePriority, get);
    return {
      givenName: pick(own.givenName, (v) => v.givenName),
      familyName: pick(own.familyName, (v) => v.familyName),
      birthDate: pick(settings.birthDate, (v) => v.birthDate),
      sex: pick(own.sex, (v) => v.sex),
      heightCm: pick(own.heightCm, (v) => v.heightCm),
      weightKg: pick(own.weightKg, (v) => v.weightKg),
      avatar: avatarVersion(own.avatarKey),
      hasPassword,
    };
  }

  @Get("profile")
  @ApiOperation({ summary: "Personal data with the source of each value, photo version" })
  profile(@CurrentAuth() a: AuthContext): Promise<ProfileDto> {
    return this.view(a.userId);
  }

  @Patch("profile")
  @ApiOperation({ summary: "Change name and personal data; null clears a field" })
  @ApiZodBody(ProfilePatch)
  async updateProfile(
    @CurrentAuth() a: AuthContext,
    @ValidBody(ProfilePatch) body: z.output<typeof ProfilePatch>,
  ): Promise<ProfileDto> {
    const { displayName, birthDate, ...rest } = body;
    if (displayName !== undefined) await this.repos.users.updateProfile(a.userId, { displayName });
    if (birthDate !== undefined) {
      const settings = await this.repos.settings.get(a.userId);
      await this.repos.settings.save(a.userId, { ...settings, birthDate });
    }
    const personal = Object.fromEntries(
      Object.entries(rest).filter(([, v]) => v !== undefined),
    ) as Partial<PersonalProfile>;
    if (Object.keys(personal).length > 0) await this.repos.profiles.save(a.userId, personal);
    return this.view(a.userId);
  }

  @Put("avatar")
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor("photo", { limits: { fileSize: MAX_AVATAR_BYTES + 1, files: 1 } }),
  )
  @ApiOperation({
    summary: "Set the profile photo: WebP up to 1024 px and 300 KB; metadata is removed",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: { type: "object", properties: { photo: { type: "string", format: "binary" } } },
  })
  async setAvatar(
    @CurrentAuth() a: AuthContext,
    @UploadedFile() file: MulterFile | undefined,
  ): Promise<ProfileDto> {
    if (!file) throw new UnprocessableEntityException("No file in field 'photo'");
    let clean: Uint8Array;
    try {
      clean = cleanWebp(new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.size));
    } catch (e) {
      if (e instanceof InvalidImageError) throw new UnprocessableEntityException(e.message);
      throw e;
    }
    const key = `${a.userId}/${createHash("sha256").update(clean).digest("hex")}.web`;
    await this.files.put(key, clean);
    const previous = await this.repos.profiles.setAvatar(a.userId, key);
    if (previous && previous !== key) await this.files.delete([previous]);
    return this.view(a.userId);
  }

  @Get("avatar")
  @ApiOperation({ summary: "The profile photo (image/webp)" })
  async avatar(@CurrentAuth() a: AuthContext, @Res() res: Response): Promise<void> {
    const key = (await this.repos.profiles.get(a.userId)).avatarKey;
    const bytes = key ? await this.files.get(key) : null;
    if (!bytes) throw new NotFoundException("No profile photo");
    res
      .status(200)
      .set({
        "Content-Type": "image/webp",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      })
      .send(Buffer.from(bytes));
  }

  @Delete("avatar")
  @HttpCode(200)
  @ApiOperation({ summary: "Remove the profile photo" })
  async deleteAvatar(@CurrentAuth() a: AuthContext): Promise<ProfileDto> {
    const previous = await this.repos.profiles.setAvatar(a.userId, null);
    if (previous) await this.files.delete([previous]);
    return this.view(a.userId);
  }
}
