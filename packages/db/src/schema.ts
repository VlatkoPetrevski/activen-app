/**
 * ActiveN PostgreSQL schema. Column names are snake_case; TypeScript properties follow the domain
 * (Garmin) vocabulary. Timestamps are `timestamptz`; calendar dates are `date` in the athlete's
 * timezone; vendor instants keep Garmin's Unix seconds.
 */
import {
  APPEARANCES,
  BILLING_INTERVALS,
  PAID_TIERS,
  SEXES,
  SUBSCRIPTION_STATUSES,
  VENDORS,
  ZONE_BASES,
  type WorkoutStructure,
} from "@activen/domain";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** A `timestamptz not null default now()` column; the name defaults to `created_at`. */
const createdAt = (name = "created_at") =>
  timestamp(name, { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const id = () => uuid("id").primaryKey().defaultRandom();

// --- Enums ----------------------------------------------------------------------------------------

export const vendorEnum = pgEnum("vendor", VENDORS);
export const authProviderEnum = pgEnum("auth_provider", ["google", "apple", "email"]);
export const roleEnum = pgEnum("role", ["athlete", "coach", "admin"]);
export const unitSystemEnum = pgEnum("unit_system", ["metric", "imperial"]);
export const hrZoneModeEnum = pgEnum("hr_zone_mode", ["source", "vendor", "manual"]);
export const connectionStatusEnum = pgEnum("connection_status", ["active", "revoked", "error"]);
export const planKindEnum = pgEnum("plan_kind", ["workout", "rest"]);
export const coachLinkStatusEnum = pgEnum("coach_link_status", ["invited", "active", "ended"]);
export const consentScopeEnum = pgEnum("consent_scope", [
  "activities",
  "sleep_recovery",
  "location",
  "comments",
]);
export const loginTokenPurposeEnum = pgEnum("login_token_purpose", [
  "sign_in",
  "link",
  "register",
  "reset",
]);
export const syncStatusEnum = pgEnum("sync_status", [
  "pending",
  "processing",
  "processed",
  "failed",
  "skipped",
]);

// --- Identity -------------------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email"),
    displayName: text("display_name").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** Sign-in with Google, Apple or email also needs a passkey (two steps). */
    requirePasskey: boolean("require_passkey").notNull().default(false),
  },
  (t) => [
    uniqueIndex("users_email_uq")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.deletedAt} is null`),
  ],
);

/** One row per external login (Google `sub`, Apple `sub`, verified email). */
export const authIdentities = pgTable(
  "auth_identities",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: authProviderEnum("provider").notNull(),
    providerSubject: text("provider_subject").notNull(),
    email: text("email"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auth_identities_provider_subject_uq").on(t.provider, t.providerSubject),
    index("auth_identities_user_idx").on(t.userId),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

/**
 * A signed-in device/browser. Refresh tokens rotate within a session; revoking the session signs the
 * device out. `expires_at` is the absolute lifetime (re-authentication required afterwards).
 */
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    lastUsedAt: createdAt("last_used_at"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason"),
    /** Short device label for the "signed-in devices" list (truncated User-Agent). */
    userAgent: text("user_agent"),
    /** How the session was started: google, apple, email, passkey (RFC 8176 style). */
    amr: text("amr")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Last time a passkey was verified in this session (sign-in, second step or step-up). */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** WebAuthn credentials (passkeys). Only the public key is stored; the private key never leaves the device. */
export const passkeys = pgTable(
  "passkeys",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Credential ID, base64url. */
    credentialId: text("credential_id").notNull(),
    publicKey: bytea("public_key").notNull(),
    /** Signature counter (0 for most synced passkeys); a decrease means a cloned authenticator. */
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    transports: text("transports")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** singleDevice / multiDevice (synced, e.g. iCloud Keychain, Google Password Manager). */
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull().default(false),
    name: text("name").notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("passkeys_credential_uq").on(t.credentialId),
    index("passkeys_user_idx").on(t.userId),
    check("passkeys_name_ck", sql`char_length(${t.name}) between 1 and 60`),
  ],
);

/**
 * One-time WebAuthn challenges (5 minutes). A sign-in waiting for its second step keeps here the
 * hash of the token the client holds and the user it is for.
 */
export const authChallenges = pgTable(
  "auth_challenges",
  {
    id: id(),
    purpose: text("purpose", { enum: ["register", "sign_in", "mfa", "step_up"] }).notNull(),
    challenge: text("challenge").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 of the second-step token (purpose mfa) or the session (step_up). */
    bindingHash: text("binding_hash"),
    /** The first factor of a pending two-step sign-in (google, apple, email). */
    method: text("method"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("auth_challenges_expires_idx").on(t.expiresAt),
    check(
      "auth_challenges_purpose_ck",
      sql`${t.purpose} in ('register', 'sign_in', 'mfa', 'step_up')`,
    ),
  ],
);

/** Refresh tokens are stored only as SHA-256 hashes; a used token is never valid again. */
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: id(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    tokenHash: bytea("token_hash").notNull(),
    issuedAt: createdAt("issued_at"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("refresh_tokens_hash_uq").on(t.tokenHash),
    index("refresh_tokens_session_idx").on(t.sessionId),
  ],
);

/** Single-use email magic-link tokens (hash only), for sign-in or for linking an email to a user. */
export const loginTokens = pgTable(
  "login_tokens",
  {
    id: id(),
    tokenHash: bytea("token_hash").notNull(),
    email: text("email").notNull(),
    purpose: loginTokenPurposeEnum("purpose").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    /** Registration only: what the account is created with once the address is confirmed. */
    payload: jsonb("payload"),
  },
  (t) => [
    uniqueIndex("login_tokens_hash_uq").on(t.tokenHash),
    index("login_tokens_email_idx").on(t.email, t.createdAt),
    check("login_tokens_link_user_ck", sql`(${t.purpose} = 'link') = (${t.userId} is not null)`),
  ],
);

/**
 * A password for an account (ADR-0010 addendum, 29.11.2026). Only an Argon2id hash (PHC string,
 * its own salt and parameters); counters for the per-account lockout after repeated failures.
 */
export const passwordCredentials = pgTable("password_credentials", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** AthleteSettings (domain/athlete-settings.ts). One row per user; missing row = defaults. */
export const athleteSettings = pgTable(
  "athlete_settings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    locale: text("locale"),
    unitSystem: unitSystemEnum("unit_system").notNull().default("metric"),
    timeZone: text("time_zone").notNull().default("Europe/Skopje"),
    sourcePriority: vendorEnum("source_priority").array().notNull(),
    hrZoneMode: hrZoneModeEnum("hr_zone_mode").notNull().default("source"),
    hrZoneVendor: vendorEnum("hr_zone_vendor"),
    maxHeartRate: smallint("max_heart_rate"),
    birthDate: date("birth_date", { mode: "string" }),
    workoutSuggestions: boolean("workout_suggestions").notNull().default(true),
    sleepNeedMinutes: smallint("sleep_need_minutes").notNull().default(480),
    briefingReminder: boolean("briefing_reminder").notNull().default(false),
    briefingTime: text("briefing_time").notNull().default("07:00"),
    appearance: text("appearance", { enum: APPEARANCES }).notNull().default("auto"),
    restingHeartRate: smallint("resting_heart_rate"),
    lthr: smallint("lthr"),
    zoneBasis: text("zone_basis", { enum: ZONE_BASES }).notNull().default("max"),
    zoneValues: real("zone_values").array(),
    /** The athlete agreed that the briefing's numbers go to the AI provider (ADR-0018). */
    aiBriefing: boolean("ai_briefing").notNull().default(false),
    aiConsentAt: timestamp("ai_consent_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("athlete_settings_sleep_need_ck", sql`${t.sleepNeedMinutes} between 300 and 720`),
    check(
      "athlete_settings_briefing_time_ck",
      sql`${t.briefingTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
    check(
      "athlete_settings_hr_zone_vendor_ck",
      sql`(${t.hrZoneMode} = 'vendor') = (${t.hrZoneVendor} is not null) and ${t.hrZoneVendor} is distinct from 'manual'`,
    ),
    check(
      "athlete_settings_max_hr_ck",
      sql`${t.maxHeartRate} is null or ${t.maxHeartRate} between 100 and 250`,
    ),
    check(
      "athlete_settings_appearance_ck",
      sql`${t.appearance} in ('auto', 'light', 'dark', 'sun')`,
    ),
    check("athlete_settings_zone_basis_ck", sql`${t.zoneBasis} in ('bpm', 'max', 'hrr', 'lthr')`),
    check(
      "athlete_settings_resting_hr_ck",
      sql`${t.restingHeartRate} is null or ${t.restingHeartRate} between 25 and 120`,
    ),
    check("athlete_settings_lthr_ck", sql`${t.lthr} is null or ${t.lthr} between 100 and 230`),
    check(
      "athlete_settings_zone_values_ck",
      sql`${t.zoneValues} is null or cardinality(${t.zoneValues}) = 4`,
    ),
  ],
);

/** Personal data entered in ActiveN (vendor data only fills the gaps; see vendor_profiles). */
export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    givenName: text("given_name"),
    familyName: text("family_name"),
    sex: text("sex", { enum: SEXES }),
    heightCm: real("height_cm"),
    weightKg: real("weight_kg"),
    /** File store key of the profile photo (256 px WebP, metadata stripped). */
    avatarKey: text("avatar_key"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("user_profiles_sex_ck", sql`${t.sex} is null or ${t.sex} in ('female', 'male', 'other')`),
    check(
      "user_profiles_height_ck",
      sql`${t.heightCm} is null or ${t.heightCm} between 100 and 250`,
    ),
    check(
      "user_profiles_weight_ck",
      sql`${t.weightKg} is null or ${t.weightKg} between 30 and 250`,
    ),
  ],
);

/** What each connected app reports about the athlete (refreshed on connect and sync). */
export const vendorProfiles = pgTable(
  "vendor_profiles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    vendor: vendorEnum("vendor").notNull(),
    givenName: text("given_name"),
    familyName: text("family_name"),
    birthDate: date("birth_date", { mode: "string" }),
    sex: text("sex", { enum: SEXES }),
    heightCm: real("height_cm"),
    weightKg: real("weight_kg"),
    maxHeartRate: smallint("max_heart_rate"),
    restingHeartRate: smallint("resting_heart_rate"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.vendor] })],
);

// --- Vendor data ----------------------------------------------------------------------------------

/** OAuth connection to a vendor. Tokens are encrypted by the application (envelope encryption). */
export const vendorConnections = pgTable(
  "vendor_connections",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    vendor: vendorEnum("vendor").notNull(),
    externalUserId: text("external_user_id").notNull(),
    status: connectionStatusEnum("status").notNull().default("active"),
    accessTokenEnc: bytea("access_token_enc"),
    refreshTokenEnc: bytea("refresh_token_enc"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    scopes: text("scopes")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    connectedAt: createdAt("connected_at"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastError: text("last_error"),
  },
  (t) => [
    uniqueIndex("vendor_connections_user_vendor_uq").on(t.userId, t.vendor),
    uniqueIndex("vendor_connections_vendor_external_uq").on(t.vendor, t.externalUserId),
  ],
);

/** Raw activity per source, in Garmin vocabulary. Merging across sources is computed, not stored. */
export const sourceActivities = pgTable(
  "source_activities",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    vendor: vendorEnum("vendor").notNull(),
    externalId: text("external_id").notNull(),
    activityName: text("activity_name").notNull(),
    activityType: text("activity_type").notNull(),
    calendarDate: date("calendar_date", { mode: "string" }).notNull(),
    startTimeInSeconds: bigint("start_time_in_seconds", { mode: "number" }).notNull(),
    startTimeOffsetInSeconds: integer("start_time_offset_in_seconds").notNull().default(0),
    durationInSeconds: integer("duration_in_seconds").notNull(),
    movingDurationInSeconds: integer("moving_duration_in_seconds"),
    distanceInMeters: doublePrecision("distance_in_meters"),
    totalElevationGainInMeters: doublePrecision("total_elevation_gain_in_meters"),
    trainingLoad: doublePrecision("training_load"),
    averageHeartRateInBeatsPerMinute: doublePrecision("average_heart_rate_in_beats_per_minute"),
    maxHeartRateInBeatsPerMinute: doublePrecision("max_heart_rate_in_beats_per_minute"),
    averagePowerInWatts: doublePrecision("average_power_in_watts"),
    activeKilocalories: doublePrecision("active_kilocalories"),
    gearName: text("gear_name"),
    isRace: boolean("is_race").notNull().default(false),
    deleted: boolean("deleted").notNull().default(false),
    /** Original vendor payload, kept for re-processing when mappings improve. */
    raw: jsonb("raw"),
    receivedAt: createdAt("received_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("source_activities_vendor_external_uq").on(t.vendor, t.externalId),
    index("source_activities_user_date_idx").on(t.userId, t.calendarDate),
    check("source_activities_duration_ck", sql`${t.durationInSeconds} >= 0`),
  ],
);

/**
 * What a detailed source (a FIT/GPX/TCX file, a vendor's activity file) adds to an activity:
 * laps, samples for charts, the simplified route, the recording device and strength sets.
 * One row per source activity; removed with it.
 */
export const activityDetails = pgTable("activity_details", {
  activityId: uuid("activity_id")
    .primaryKey()
    .references(() => sourceActivities.id, { onDelete: "cascade" }),
  laps: jsonb("laps")
    .notNull()
    .default(sql`'[]'::jsonb`),
  /** Column per channel, ≤1 Hz and ≤20 000 rows (see @activen/importers `thinStreams`). */
  streams: jsonb("streams"),
  /** Simplified GPS track as [lat, lon] pairs; shown only with the "location" consent. */
  route: jsonb("route"),
  device: jsonb("device"),
  exercises: jsonb("exercises")
    .notNull()
    .default(sql`'[]'::jsonb`),
  updatedAt: updatedAt(),
});

export const importStatusEnum = pgEnum("import_status", ["imported", "duplicate", "failed"]);

/**
 * Every uploaded file and what became of it. The SHA-256 recognises a file uploaded again; the
 * original bytes are kept in the file store (`storage_key`) so activities can be re-read when
 * the importers improve, and are deleted with the account.
 */
export const activityFiles = pgTable(
  "activity_files",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sha256: text("sha256").notNull(),
    format: text("format"),
    fileName: text("file_name").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key"),
    status: importStatusEnum("status").notNull(),
    /** The activity created, or the existing one it duplicates. */
    activityId: uuid("activity_id").references(() => sourceActivities.id, {
      onDelete: "set null",
    }),
    errorCode: text("error_code"),
    createdAt: createdAt(),
  },
  (t) => [
    index("activity_files_user_sha_idx").on(t.userId, t.sha256),
    index("activity_files_user_created_idx").on(t.userId, t.createdAt),
  ],
);

/**
 * Morning recovery data per day and source (domain/readiness.ts `WellnessRecord`). Vendors write
 * their own row; what the athlete types in the morning is the `manual` row. Merged on read.
 */
export const dailyWellness = pgTable(
  "daily_wellness",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calendarDate: date("calendar_date", { mode: "string" }).notNull(),
    source: vendorEnum("source").notNull(),
    sleepDurationInSeconds: integer("sleep_duration_s"),
    sleepScore: smallint("sleep_score"),
    /** The athlete's own rating of the night, 1–5 (morning input). */
    sleepQuality: smallint("sleep_quality"),
    restingHeartRate: smallint("resting_hr"),
    lastNightHrvMs: doublePrecision("hrv_ms"),
    vendorReadiness: smallint("vendor_readiness"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.calendarDate, t.source] }),
    check(
      "daily_wellness_ranges_ck",
      sql`(${t.sleepDurationInSeconds} is null or ${t.sleepDurationInSeconds} between 0 and 86400)
        and (${t.sleepScore} is null or ${t.sleepScore} between 0 and 100)
        and (${t.sleepQuality} is null or ${t.sleepQuality} between 1 and 5)
        and (${t.restingHeartRate} is null or ${t.restingHeartRate} between 20 and 200)
        and (${t.lastNightHrvMs} is null or ${t.lastNightHrvMs} between 0 and 500)
        and (${t.vendorReadiness} is null or ${t.vendorReadiness} between 0 and 100)`,
    ),
  ],
);

/**
 * Paid subscriptions (ADR-0016): the provider (Stripe) fills them, every rule reads them
 * (`entitlements`, `adminRevenue` in contracts). `provider_ref` keeps webhooks idempotent.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tier: text("tier", { enum: PAID_TIERS }).notNull(),
    coachId: uuid("coach_id").references(() => users.id, { onDelete: "set null" }),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("EUR"),
    interval: text("interval", { enum: BILLING_INTERVALS }).notNull(),
    status: text("status", { enum: SUBSCRIPTION_STATUSES }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    provider: text("provider").notNull().default("manual"),
    providerRef: text("provider_ref"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("subscriptions_user_idx").on(t.userId),
    uniqueIndex("subscriptions_provider_ref_uq").on(t.provider, t.providerRef),
    check("subscriptions_tier_ck", sql`${t.tier} in ('plan', 'coach')`),
    check(
      "subscriptions_status_ck",
      sql`${t.status} in ('trialing', 'active', 'past_due', 'canceled')`,
    ),
    check("subscriptions_interval_ck", sql`${t.interval} in ('month', 'year')`),
    // A Coach subscription names its coach (checked when written; the coach may later delete
    // the account, which leaves the subscription's history with no coach).
    check("subscriptions_price_ck", sql`${t.priceCents} >= 0`),
  ],
);

/** Charges of a subscription: paid, failed, refunded or disputed (chargeback). */
export const subscriptionPayments = pgTable(
  "subscription_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    status: text("status", { enum: ["paid", "failed", "refunded", "disputed"] }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    providerRef: text("provider_ref"),
  },
  (t) => [
    index("subscription_payments_time_idx").on(t.occurredAt),
    uniqueIndex("subscription_payments_ref_uq").on(t.providerRef),
    check(
      "subscription_payments_status_ck",
      sql`${t.status} in ('paid', 'failed', 'refunded', 'disputed')`,
    ),
  ],
);

/**
 * The AI-written advice of one morning (ADR-0018): written once, then read by the athlete, the
 * email and the coach. Tokens and cost are kept for the operator's budget; the numbers sent are
 * not stored.
 */
export const briefingAi = pgTable(
  "briefing_ai",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calendarDate: date("calendar_date", { mode: "string" }).notNull(),
    status: text("status", { enum: ["pending", "ready", "failed"] }).notNull(),
    text: text("text"),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** Cost in millionths of a US dollar. */
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
    /** The athlete's verdict: 1 useful, −1 not. */
    feedback: smallint("feedback"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.calendarDate] }),
    index("briefing_ai_created_idx").on(t.createdAt),
    check("briefing_ai_status_ck", sql`${t.status} in ('pending', 'ready', 'failed')`),
    check("briefing_ai_feedback_ck", sql`${t.feedback} is null or ${t.feedback} in (-1, 1)`),
  ],
);

/** Sent notifications; the unique key makes each one at-most-once per user, kind and day. */
export const notificationLog = pgTable(
  "notification_log",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    calendarDate: date("calendar_date", { mode: "string" }).notNull(),
    sentAt: createdAt("sent_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.calendarDate] })],
);

/**
 * The athlete's goal in their own words ("маратон за 3:30"), with an optional race date. The
 * athlete or their coach writes it; paces are derived from the text, never stored.
 */
export const athleteGoals = pgTable(
  "athlete_goals",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    raceDate: date("race_date", { mode: "string" }),
    setBy: uuid("set_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [check("athlete_goals_text_ck", sql`char_length(${t.text}) between 1 and 300`)],
);

/** Immutable, versioned HR zone profiles (HR-04, HR-05). */
export const hrZoneProfiles = pgTable(
  "hr_zone_profiles",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: vendorEnum("source").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    zones: jsonb("zones").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("hr_zone_profiles_user_source_version_uq").on(t.userId, t.source, t.version)],
);

// --- Planning -------------------------------------------------------------------------------------

export const planEntries = pgTable(
  "plan_entries",
  {
    id: id(),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calendarDate: date("calendar_date", { mode: "string" }).notNull(),
    kind: planKindEnum("kind").notNull(),
    description: text("description").notNull(),
    plannedActivityType: text("planned_activity_type"),
    plannedDistanceInMeters: doublePrecision("planned_distance_in_meters"),
    plannedDurationInSeconds: integer("planned_duration_in_seconds"),
    notes: text("notes"),
    /** Accepted workout steps (WorkoutStructure); the description stays the source of truth. */
    structure: jsonb("structure").$type<WorkoutStructure>(),
    /** BCP-47 language the description was written in (user content is not auto-translated). */
    language: text("language"),
    sequence: smallint("sequence").notNull().default(0),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("plan_entries_athlete_date_idx").on(t.athleteId, t.calendarDate)],
);

/** History of plan changes (PLAN-06): one snapshot per version. */
export const planEntryVersions = pgTable(
  "plan_entry_versions",
  {
    planEntryId: uuid("plan_entry_id")
      .notNull()
      .references(() => planEntries.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    changedBy: uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
    changedAt: createdAt("changed_at"),
  },
  (t) => [primaryKey({ columns: [t.planEntryId, t.version] })],
);

/** Manual plan ↔ activity decision (matching rule 5); `activity_id` null = explicitly unlinked. */
export const planLinkOverrides = pgTable("plan_link_overrides", {
  planEntryId: uuid("plan_entry_id")
    .primaryKey()
    .references(() => planEntries.id, { onDelete: "cascade" }),
  activityId: uuid("activity_id").references(() => sourceActivities.id, { onDelete: "set null" }),
  setBy: uuid("set_by").references(() => users.id, { onDelete: "set null" }),
  setAt: createdAt("set_at"),
});

/**
 * The rating of an activity: perceived effort (1–10), feel (1–5), comment. From the watch when
 * the athlete rated it there, otherwise entered in ActiveN; the athlete's own entry wins.
 */
export const activityFeedback = pgTable(
  "activity_feedback",
  {
    id: id(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => sourceActivities.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    perceivedEffort: smallint("perceived_effort"),
    feel: smallint("feel"),
    comment: text("comment"),
    language: text("language"),
    /** `device`: rated on the watch and read from the file; `athlete`: entered in ActiveN. */
    source: text("source", { enum: ["athlete", "device"] })
      .notNull()
      .default("athlete"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("activity_feedback_activity_uq").on(t.activityId),
    check("activity_feedback_source_ck", sql`${t.source} in ('athlete', 'device')`),
    check(
      "activity_feedback_effort_ck",
      sql`${t.perceivedEffort} is null or ${t.perceivedEffort} between 1 and 10`,
    ),
    check("activity_feedback_feel_ck", sql`${t.feel} is null or ${t.feel} between 1 and 5`),
  ],
);

// --- Coaching -------------------------------------------------------------------------------------

export const coachAthletes = pgTable(
  "coach_athletes",
  {
    id: id(),
    coachId: uuid("coach_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: coachLinkStatusEnum("status").notNull().default("invited"),
    invitedAt: createdAt("invited_at"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("coach_athletes_open_uq")
      .on(t.coachId, t.athleteId)
      .where(sql`${t.status} <> 'ended'`),
    check("coach_athletes_not_self_ck", sql`${t.coachId} <> ${t.athleteId}`),
  ],
);

/** What a coach may see; granted and revoked by the athlete. */
export const consentGrants = pgTable(
  "consent_grants",
  {
    id: id(),
    coachAthleteId: uuid("coach_athlete_id")
      .notNull()
      .references(() => coachAthletes.id, { onDelete: "cascade" }),
    scope: consentScopeEnum("scope").notNull(),
    grantedAt: createdAt("granted_at"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("consent_grants_active_uq")
      .on(t.coachAthleteId, t.scope)
      .where(sql`${t.revokedAt} is null`),
  ],
);

// --- Sync, content, audit -------------------------------------------------------------------------

/** Incoming vendor events. The unique key makes processing idempotent (SYNC-05). */
export const syncEvents = pgTable(
  "sync_events",
  {
    id: id(),
    vendor: vendorEnum("vendor").notNull(),
    objectId: text("object_id").notNull(),
    aspect: text("aspect").notNull(),
    eventTime: timestamp("event_time", { withTimezone: true }).notNull(),
    payload: jsonb("payload"),
    status: syncStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    /** Set when a worker claims the event; a stale claim (crashed worker) expires after the lease. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    lastError: text("last_error"),
    receivedAt: createdAt("received_at"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("sync_events_idempotency_uq").on(t.vendor, t.objectId, t.aspect, t.eventTime),
    index("sync_events_pending_idx").on(t.status, t.receivedAt),
  ],
);

/** Translations of ActiveN-authored content (templates, library, nutrition) — ADR-0008 §7. */
export const contentTranslations = pgTable(
  "content_translations",
  {
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    field: text("field").notNull(),
    locale: text("locale").notNull(),
    text: text("text").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.entityType, t.entityId, t.field, t.locale] })],
);

/**
 * Conversation between an athlete and their coach: recommendations, replies, questions. Optionally
 * about one activity or plan entry. Both sides read the athlete's thread.
 */
export const comments = pgTable(
  "comments",
  {
    id: id(),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    activityId: uuid("activity_id").references(() => sourceActivities.id, { onDelete: "set null" }),
    planEntryId: uuid("plan_entry_id").references(() => planEntries.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    language: text("language"),
    createdAt: createdAt(),
  },
  (t) => [
    index("comments_athlete_idx").on(t.athleteId, t.createdAt),
    check("comments_body_ck", sql`length(${t.body}) between 1 and 4000`),
  ],
);

/** Who looked at whose data (coach access to athlete data, admin support). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    subjectUserId: uuid("subject_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    details: jsonb("details"),
    at: createdAt("at"),
  },
  (t) => [index("audit_log_subject_idx").on(t.subjectUserId, t.at)],
);
