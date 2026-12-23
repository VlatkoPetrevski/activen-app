import "reflect-metadata";
import { Module, VersioningType, type DynamicModule, type INestApplication } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import type { Express } from "express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { randomUUID } from "node:crypto";
import { LoggerModule, Logger as PinoLogger } from "nestjs-pino";
import type { AppConfig } from "./config.js";
import { DatabaseModule } from "./database.module.js";
import { AdminBootstrap } from "./admin/admin-bootstrap.js";
import { AdminController } from "./admin/admin.controller.js";
import { AuthController, WellKnownController } from "./auth/auth.controller.js";
import { AuthGuard } from "./auth/auth.guard.js";
import { AuthService } from "./auth/auth.service.js";
import { PasskeyService } from "./auth/passkeys.service.js";
import { SecurityController } from "./auth/security.controller.js";
import { ProfileController } from "./me/profile.controller.js";
import { IdTokenVerifier, remoteIdTokenKeys, type IdTokenKeys } from "./auth/id-token.verifier.js";
import { LogMailer, SmtpMailer, type Mailer } from "./auth/mailer.js";
import { Argon2PasswordHasher } from "./auth/password.hasher.js";
import { TokenService } from "./auth/token.service.js";
import { BriefingController } from "./briefing/briefing.controller.js";
import { BriefingReminderWorker } from "./briefing/briefing-reminder.worker.js";
import { BriefingService } from "./briefing/briefing.service.js";
import { HealthController } from "./health/health.controller.js";
import { MeController } from "./me/me.controller.js";
import { AthleteController } from "./training/athlete.controller.js";
import { CoachController } from "./training/coach.controller.js";
import { TrainingService } from "./training/training.service.js";
import { ProblemFilter } from "./problem.filter.js";
import { ReferenceController } from "./reference/reference.controller.js";
import {
  APP_CONFIG,
  FILE_STORE,
  ID_TOKEN_VERIFIER,
  MAILER,
  TOKEN_SERVICE,
  POLAR_CLIENT,
  TOKEN_CIPHER,
  WORKOUT_AI,
  BRIEFING_WRITER,
  PASSWORD_HASHER,
} from "./tokens.js";
import { LocalFileStore, type FileStore } from "./imports/file-store.js";
import { ImportService } from "./imports/import.service.js";
import { ImportsController } from "./imports/imports.controller.js";
import {
  ConnectionsController,
  PolarCallbackController,
} from "./connections/connections.controller.js";
import { PolarClient } from "./connections/polar.client.js";
import { PolarService } from "./connections/polar.service.js";
import { SyncWorker } from "./connections/sync.worker.js";
import { TokenCipher } from "./connections/token-cipher.js";
import { AnthropicWorkoutAi, type WorkoutAi } from "./workouts/structurer.js";
import {
  AnthropicBriefingWriter,
  BriefingAiService,
  type BriefingWriter,
} from "./briefing/briefing-ai.js";
import { WorkoutsController } from "./workouts/workouts.controller.js";

/** Replaceable collaborators (tests use local keys and a capturing mailer). */
export interface AppOverrides {
  idTokenKeys?: IdTokenKeys;
  mailer?: Mailer;
  /** Workout AI for tests (null = off). */
  workoutAi?: WorkoutAi | null;
  briefingWriter?: BriefingWriter | null;
  /** Original-file storage for tests (memory). */
  fileStore?: FileStore;
  /** Polar client for tests (fake HTTP). */
  polarClient?: PolarClient | null;
}

@Module({})
export class AppModule {
  static forRoot(config: AppConfig, overrides: AppOverrides = {}): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: config.LOG_LEVEL,
            genReqId: (req, res) => {
              const incoming = req.headers["x-request-id"];
              const id =
                typeof incoming === "string" && incoming.length <= 128 ? incoming : randomUUID();
              res.setHeader("x-request-id", id);
              return id;
            },
            // Never log credentials or tokens.
            redact: [
              "req.headers.authorization",
              "req.headers.cookie",
              'res.headers["set-cookie"]',
            ],
          },
        }),
        DatabaseModule.forRoot(),
        ThrottlerModule.forRoot({
          throttlers: [
            { name: "default", ttl: 60_000, limit: config.RATE_LIMIT_PER_MINUTE },
            {
              name: "auth",
              ttl: 60_000,
              limit: config.AUTH_RATE_LIMIT_PER_MINUTE,
              skipIf: (ctx) => ctx.getClass() !== AuthController,
            },
            {
              name: "imports",
              ttl: 60_000,
              limit: config.IMPORT_RATE_LIMIT_PER_MINUTE,
              skipIf: (ctx) =>
                ctx.getClass() !== ImportsController || ctx.getHandler().name !== "import",
            },
          ],
        }),
      ],
      controllers: [
        HealthController,
        ReferenceController,
        AuthController,
        WellKnownController,
        MeController,
        AthleteController,
        BriefingController,
        CoachController,
        WorkoutsController,
        ImportsController,
        ConnectionsController,
        PolarCallbackController,
        AdminController,
        SecurityController,
        ProfileController,
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: TOKEN_SERVICE, useFactory: () => TokenService.create(config) },
        {
          provide: ID_TOKEN_VERIFIER,
          useFactory: () =>
            new IdTokenVerifier(overrides.idTokenKeys ?? remoteIdTokenKeys(), {
              google: config.GOOGLE_CLIENT_IDS,
              apple: config.APPLE_CLIENT_IDS,
            }),
        },
        {
          provide: MAILER,
          useValue: overrides.mailer ?? mailerFor(config),
        },
        { provide: PASSWORD_HASHER, useValue: new Argon2PasswordHasher() },
        AuthService,
        PasskeyService,
        AdminBootstrap,
        TrainingService,
        BriefingService,
        BriefingAiService,
        BriefingReminderWorker,
        ImportService,
        PolarService,
        SyncWorker,
        {
          provide: TOKEN_CIPHER,
          useValue: config.ACTIVEN_TOKEN_KEY ? new TokenCipher(config.ACTIVEN_TOKEN_KEY) : null,
        },
        {
          provide: POLAR_CLIENT,
          useValue:
            overrides.polarClient !== undefined
              ? overrides.polarClient
              : config.POLAR_CLIENT_ID && config.POLAR_CLIENT_SECRET
                ? new PolarClient(config.POLAR_CLIENT_ID, config.POLAR_CLIENT_SECRET)
                : null,
        },
        {
          provide: FILE_STORE,
          useValue: overrides.fileStore ?? new LocalFileStore(config.ACTIVEN_FILE_STORE_DIR),
        },
        {
          provide: BRIEFING_WRITER,
          useValue:
            overrides.briefingWriter !== undefined
              ? overrides.briefingWriter
              : config.ACTIVEN_AI_API_KEY
                ? new AnthropicBriefingWriter(
                    config.ACTIVEN_AI_API_KEY,
                    config.ACTIVEN_AI_BRIEFING_MODEL,
                  )
                : null,
        },
        {
          provide: WORKOUT_AI,
          useValue:
            overrides.workoutAi !== undefined
              ? overrides.workoutAi
              : config.ACTIVEN_AI_API_KEY && config.ACTIVEN_AI_MODEL
                ? new AnthropicWorkoutAi(config.ACTIVEN_AI_API_KEY, config.ACTIVEN_AI_MODEL)
                : null,
        },
        // Order matters: rate limiting runs before authentication.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
      exports: [APP_CONFIG],
    };
  }
}

/** Builds the configured application (used by main.ts and by the e2e tests). */
export async function createApp(
  config: AppConfig,
  overrides: AppOverrides = {},
): Promise<INestApplication> {
  // rawBody: webhook signatures are computed over the exact bytes received.
  const app = await NestFactory.create(AppModule.forRoot(config, overrides), {
    bufferLogs: true,
    rawBody: true,
  });
  (app.getHttpAdapter().getInstance() as Express).set("trust proxy", config.TRUST_PROXY_HOPS);
  // Security headers. The API serves JSON only, so its policy is the strictest; /docs (Swagger UI)
  // needs its own scripts and styles.
  const strict = helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: config.NODE_ENV === "production" && {
      maxAge: 63_072_000,
      includeSubDomains: true,
      preload: true,
    },
  });
  const docs = helmet({ contentSecurityPolicy: false, strictTransportSecurity: false });
  app.use((req: { path: string }, res: unknown, next: () => void) =>
    (req.path.startsWith("/docs") ? docs : strict)(req as never, res as never, next),
  );
  app.use(cookieParser());
  app.useLogger(app.get(PinoLogger));
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
  app.enableCors({ origin: config.CORS_ORIGINS, credentials: true });
  app.useGlobalFilters(new ProblemFilter());
  app.enableShutdownHooks();

  const openApi = new DocumentBuilder()
    .setTitle("ActiveN API")
    .setDescription("Training planning, coach–athlete workplace and multi-vendor analytics")
    .setVersion("0.2.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, openApi), {
    jsonDocumentUrl: "docs/openapi.json",
  });
  return app;
}

function mailerFor(config: AppConfig): Mailer {
  if (
    config.EMAIL_TRANSPORT === "smtp" &&
    config.SMTP_HOST &&
    config.SMTP_USER &&
    config.SMTP_PASSWORD
  )
    return new SmtpMailer({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      user: config.SMTP_USER,
      password: config.SMTP_PASSWORD,
      from: config.EMAIL_FROM,
    });
  return new LogMailer(config.NODE_ENV !== "production");
}
