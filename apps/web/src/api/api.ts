import type {
  PlanEntryCreate,
  PlanEntryUpdate,
  ProfilePatch,
  SettingsPatch,
} from "@activen/contracts/requests";
import type {
  ActivityDetailDto,
  AnalyticsSummaryDto,
  AthleteAnalyticsDto,
  ActivityDto,
  CalendarDto,
  CoachAthleteDto,
  CoachLinkDto,
  CommentDto,
  ConsentScope,
  FeedbackDto,
  IdentityDto,
  MeDto,
  PlanEntryDto,
  ProgressDto,
  ProvidersDto,
  SessionDto,
  SignInResponse,
  UserDto,
  WeatherDto,
  BriefingDto,
  MorningInputDto,
  ConnectionDto,
  ImportResultDto,
  ImportsSummaryDto,
  ManualActivityInput,
  HrZonesDto,
  ProfileDto,
  GoalDto,
  TeamInsightsDto,
  AdminAiDto,
  AdminOverviewDto,
  AdminRevenueDto,
  AiAdviceDto,
  SecondStepDto,
  SecurityDto,
  PasskeyDto,
  PasskeyChallengeDto,
} from "@activen/contracts";
import type { AthleteSettings, LocalDate, WorkoutStructure, ZoneBasis } from "@activen/domain";
import type { z } from "zod";
import type { Place } from "../lib/location.js";

export type PlanInput = z.input<typeof PlanEntryCreate>;
export type PlanPatch = z.input<typeof PlanEntryUpdate>;
export type SettingsInput = z.input<typeof SettingsPatch>;
export type PersonalInput = z.input<typeof ProfilePatch>;
export interface FeedbackInput {
  perceivedEffort: number | null;
  feel: number | null;
  comment: string | null;
}
export interface CommentInput {
  body: string;
  activityId?: string | null;
  planEntryId?: string | null;
}

/** RFC 9457 problem returned by the API (or a network failure, status 0). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly providers?: string[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Everything the app needs from the server. Two implementations: HTTP (the real API) and Demo
 * (in-memory sample data computed with the same domain rules).
 */
/** Files per upload request (the server accepts up to 20). */
export const IMPORT_BATCH = 20;

export interface Api {
  readonly mode: "http" | "demo";

  providers(): Promise<ProvidersDto>;
  /** Restores a session (refresh cookie / demo persona); false when signed out. */
  restoreSession(): Promise<boolean>;
  startEmailSignIn(email: string, locale: string): Promise<void>;
  /** Email and password (ADR-0010 addendum). Every failure: 401 `invalid_credentials`. */
  signInWithPassword(email: string, password: string): Promise<SignInResponse | SecondStepDto>;
  /** Sign-up; the account opens from the emailed link (`confirmRegistration`). */
  registerWithPassword(input: {
    email: string;
    password: string;
    displayName?: string;
    coach: boolean;
    locale: string;
  }): Promise<void>;
  confirmRegistration(token: string): Promise<SignInResponse | SecondStepDto>;
  forgotPassword(email: string, locale: string): Promise<void>;
  resetPassword(token: string, password: string): Promise<SignInResponse | SecondStepDto>;
  verifyEmailSignIn(token: string): Promise<SignInResponse | SecondStepDto>;
  signInWithIdToken(
    provider: "google" | "apple",
    idToken: string,
    nonce: string,
    displayName?: string,
  ): Promise<SignInResponse | SecondStepDto>;
  signInDemo?(persona: "athlete" | "coach" | "admin"): Promise<void>;
  /** Passkeys (WebAuthn): sign-in alone, the second step, and the person's own passkeys. */
  passkeyOptions(): Promise<PasskeyChallengeDto>;
  signInWithPasskey(challengeId: string, response: unknown): Promise<SignInResponse>;
  completeSecondStep(mfaToken: string, response: unknown): Promise<SignInResponse>;
  security(): Promise<SecurityDto>;
  passkeyRegistrationOptions(): Promise<PasskeyChallengeDto>;
  addPasskey(challengeId: string, response: unknown, name?: string): Promise<PasskeyDto>;
  renamePasskey(id: string, name: string): Promise<void>;
  removePasskey(id: string): Promise<void>;
  setRequirePasskey(on: boolean): Promise<void>;
  stepUpOptions(): Promise<PasskeyChallengeDto>;
  stepUp(challengeId: string, response: unknown): Promise<void>;
  signOut(): Promise<void>;

  me(): Promise<MeDto>;
  updateProfile(displayName: string): Promise<UserDto>;
  /** Personal data with where each value comes from (own entry or a connected app). */
  profile(): Promise<ProfileDto>;
  savePersonal(patch: PersonalInput): Promise<ProfileDto>;
  /** Profile photo: a cropped 256 px WebP made in the browser (see lib/avatar.ts). */
  uploadAvatar(photo: Blob): Promise<ProfileDto>;
  removeAvatar(): Promise<ProfileDto>;
  /** The photo as a blob URL (the request needs the sign-in), null when there is none. */
  avatarUrl(version: string): Promise<string | null>;
  /** Change the password (current one needed) or set a first one; other devices sign out. */
  changePassword(input: { current?: string; password: string }): Promise<void>;
  updateSettings(patch: SettingsInput): Promise<AthleteSettings>;
  addRole(role: "athlete" | "coach"): Promise<string[]>;
  removeRole(role: "athlete" | "coach"): Promise<string[]>;
  sessions(): Promise<SessionDto[]>;
  revokeSession(id: string): Promise<void>;
  revokeOtherSessions(): Promise<number>;
  unlinkIdentity(id: string): Promise<IdentityDto[]>;
  startEmailLink(email: string, locale: string): Promise<void>;
  verifyEmailLink(token: string): Promise<IdentityDto[]>;
  deleteAccount(): Promise<void>;

  /** Readiness and the advice for today's session (or another morning). */
  briefing(date?: LocalDate): Promise<BriefingDto>;
  /** What the athlete measured this morning: sleep and resting pulse (both null removes it). */
  saveMorningInput(date: LocalDate, input: MorningInputDto): Promise<BriefingDto>;
  /** Today's weather and air quality at a place (null when the provider is unreachable). */
  weather(place: Place): Promise<WeatherDto | null>;
  calendar(from: LocalDate, to: LocalDate): Promise<CalendarDto>;
  createPlan(input: PlanInput): Promise<PlanEntryDto>;
  updatePlan(id: string, patch: PlanPatch): Promise<PlanEntryDto>;
  deletePlan(id: string): Promise<void>;
  activities(from: LocalDate, to: LocalDate): Promise<ActivityDto[]>;
  activity(id: string): Promise<ActivityDetailDto>;
  /**
   * Uploads FIT/GPX/TCX files (at most {@link IMPORT_BATCH} per call); one result per file, in
   * order. The same workout is never stored twice (see ImportResultDto).
   */
  importActivities(files: readonly File[]): Promise<ImportResultDto[]>;
  /** The athlete's goal with its race and training paces; null when none is set. */
  goal(): Promise<GoalDto | null>;
  saveGoal(input: GoalInput): Promise<GoalDto>;
  removeGoal(): Promise<void>;
  /** Coach: an athlete's goal (active link). */
  athleteGoal(athleteId: string): Promise<GoalDto | null>;
  /** The athlete's heart-rate zones in use (active link), for a planned step's pulse. */
  athleteHrZones(athleteId: string): Promise<HrZonesDto>;
  saveAthleteGoal(athleteId: string, input: GoalInput): Promise<GoalDto>;
  /** Heart-rate zones in use today and where they come from (Profile › HR zones). */
  hrZones(): Promise<HrZonesDto>;
  /** The athlete's own zones: lower bounds of zones 2–5; switches the zones to "manual". */
  saveHrZones(
    lowerBounds: number[],
    entered?: { basis: ZoneBasis; values: number[] },
  ): Promise<HrZonesDto>;
  /** A workout entered by hand, with its check-in. */
  createActivity(input: ManualActivityInput): Promise<{ activityId: string }>;
  /** Files imported so far and the latest attempts (Profile › Sources). */
  imports(): Promise<ImportsSummaryDto>;
  /** Connectable apps (Polar…) and the athlete's connections. */
  connections(): Promise<ConnectionDto[]>;
  /** The Polar Flow page that asks the athlete to allow ActiveN (the browser goes there). */
  connectPolar(): Promise<{ authorizeUrl: string }>;
  /** Fetches what Polar Flow offers now (last 30 days). */
  syncPolar(): Promise<{ stored: number; skipped: number; mornings: number }>;
  /** Disconnects Polar; its workouts are removed here (they stay in Polar Flow). */
  disconnectPolar(): Promise<void>;
  saveFeedback(activityId: string, input: FeedbackInput): Promise<FeedbackDto>;
  progress(weeks: number): Promise<ProgressDto>;
  /** "Структурирај": steps suggested for a plan text (null when nothing is structured). */
  structureWorkout(text: string, locale: string): Promise<{ structure: WorkoutStructure | null }>;
  coaches(): Promise<CoachLinkDto[]>;
  acceptCoach(linkId: string, scopes: ConsentScope[]): Promise<void>;
  updateCoachScopes(linkId: string, scopes: ConsentScope[]): Promise<void>;
  endCoach(linkId: string): Promise<void>;
  comments(): Promise<CommentDto[]>;
  postComment(input: CommentInput): Promise<CommentDto>;

  coachAthletes(): Promise<CoachAthleteDto[]>;
  /** Analytics overview of the active athletes, attention first. */
  coachAnalytics(): Promise<AnalyticsSummaryDto[]>;
  athleteAnalytics(athleteId: string): Promise<AthleteAnalyticsDto>;
  /** The coach's team dashboard (all active athletes, their goals and suggestions). */
  coachInsights(): Promise<TeamInsightsDto>;
  /** Platform statistics for operators (role admin). */
  adminOverview(): Promise<AdminOverviewDto>;
  adminRevenue(): Promise<AdminRevenueDto>;
  adminAi(): Promise<AdminAiDto>;
  /** Only the AI advice of a morning (asked again while it is being written). */
  briefingAi(date?: LocalDate): Promise<AiAdviceDto>;
  briefingAiFeedback(date: LocalDate, value: 1 | -1 | null): Promise<void>;
  inviteAthlete(email: string): Promise<void>;
  athleteCalendar(athleteId: string, from: LocalDate, to: LocalDate): Promise<CalendarDto>;
  /** One activity of a coached athlete (requires the activities consent). */
  athleteActivity(athleteId: string, id: string): Promise<ActivityDetailDto>;
  athleteProgress(athleteId: string, weeks: number): Promise<ProgressDto>;
  /** The athlete's morning briefing (requires the sleep_recovery consent). */
  athleteBriefing(athleteId: string): Promise<BriefingDto>;
  createAthletePlan(athleteId: string, input: PlanInput): Promise<PlanEntryDto>;
  updateAthletePlan(athleteId: string, id: string, patch: PlanPatch): Promise<PlanEntryDto>;
  deleteAthletePlan(athleteId: string, id: string): Promise<void>;
  athleteComments(athleteId: string): Promise<CommentDto[]>;
  postAthleteComment(athleteId: string, input: CommentInput): Promise<CommentDto>;
  endAthlete(athleteId: string): Promise<void>;
}

/** A goal in words ("маратон за 3:30") and an optional race date. */
export interface GoalInput {
  text: string;
  raceDate: LocalDate | null;
}
