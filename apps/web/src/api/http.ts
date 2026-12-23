import type {
  BriefingDto,
  MorningInputDto,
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
  TokenResponse,
  UserDto,
  ActivityDetailDto,
  AnalyticsSummaryDto,
  AthleteAnalyticsDto,
  ActivityDto,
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
import {
  ApiError,
  type Api,
  type CommentInput,
  type FeedbackInput,
  type GoalInput,
  type PlanInput,
  type PlanPatch,
  type PersonalInput,
  type SettingsInput,
} from "./api.js";
import type { Place } from "../lib/location.js";
import { fetchWeather } from "./open-meteo.js";

/** Header required by the API for cookie-based refresh (CSRF defence, ADR-0010). */
const CSRF = { "X-Requested-With": "activen" };

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * The real API. The access token lives only in memory; the refresh token is an HttpOnly cookie the
 * browser sends to /v1/auth. A 401 triggers one refresh (shared by parallel requests) and a retry.
 */
export class HttpApi implements Api {
  readonly mode = "http" as const;
  private accessToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  constructor(
    private readonly baseUrl = "",
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  // --- transport ----------------------------------------------------------------------------------

  private async raw(method: Method, path: string, body?: unknown, auth = true): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    // Multipart bodies set their own Content-Type (with the boundary).
    const form = body instanceof FormData;
    if (body !== undefined && !form) headers["Content-Type"] = "application/json";
    if (auth && this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
    if (path.startsWith("/v1/auth/")) Object.assign(headers, CSRF);
    try {
      return await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        credentials: "include",
        ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }),
      });
    } catch {
      throw new ApiError(0, "Network error");
    }
  }

  private async request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    let res = await this.raw(method, path, body);
    if (res.status === 401 && !path.startsWith("/v1/auth/") && (await this.refresh()))
      res = await this.raw(method, path, body);
    return this.parse<T>(res);
  }

  private async parse<T>(res: Response): Promise<T> {
    if (res.status === 204) return undefined as T;
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const p = (data ?? {}) as {
        detail?: string;
        title?: string;
        code?: string;
        providers?: string[];
      };
      throw new ApiError(res.status, p.detail ?? p.title ?? res.statusText, p.code, p.providers);
    }
    return data as T;
  }

  private refresh(): Promise<boolean> {
    this.refreshing ??= (async () => {
      try {
        const res = await this.raw("POST", "/v1/auth/refresh", {}, false);
        if (!res.ok) {
          this.accessToken = null;
          return false;
        }
        this.accessToken = ((await res.json()) as TokenResponse).accessToken;
        return true;
      } catch {
        return false;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  private async signedIn<R extends SignInResponse | SecondStepDto>(res: R): Promise<R> {
    // A pending second step has no token yet.
    if ("accessToken" in res) this.accessToken = res.accessToken;
    return res;
  }

  // --- auth ---------------------------------------------------------------------------------------

  providers = () => this.request<ProvidersDto>("GET", "/v1/auth/providers");
  restoreSession = () => this.refresh();
  startEmailSignIn = async (email: string, locale: string) => {
    await this.request("POST", "/v1/auth/email/start", { email, locale });
  };
  verifyEmailSignIn = async (token: string) =>
    this.signedIn(
      await this.request<SignInResponse | SecondStepDto>("POST", "/v1/auth/email/verify", {
        token,
      }),
    );
  signInWithPassword = async (email: string, password: string) =>
    this.signedIn(
      await this.request<SignInResponse | SecondStepDto>("POST", "/v1/auth/password", {
        email,
        password,
      }),
    );
  registerWithPassword: Api["registerWithPassword"] = async (input) => {
    await this.request("POST", "/v1/auth/password/register", input);
  };
  confirmRegistration = async (token: string) =>
    this.signedIn(
      await this.request<SignInResponse | SecondStepDto>("POST", "/v1/auth/password/confirm", {
        token,
      }),
    );
  forgotPassword = async (email: string, locale: string) => {
    await this.request("POST", "/v1/auth/password/forgot", { email, locale });
  };
  resetPassword = async (token: string, password: string) =>
    this.signedIn(
      await this.request<SignInResponse | SecondStepDto>("POST", "/v1/auth/password/reset", {
        token,
        password,
      }),
    );
  signInWithIdToken = async (
    provider: "google" | "apple",
    idToken: string,
    nonce: string,
    displayName?: string,
  ) =>
    this.signedIn(
      await this.request<SignInResponse | SecondStepDto>("POST", `/v1/auth/${provider}`, {
        idToken,
        nonce,
        ...(displayName ? { displayName } : {}),
      }),
    );
  passkeyOptions = () => this.request<PasskeyChallengeDto>("POST", "/v1/auth/passkey/options");
  signInWithPasskey = async (challengeId: string, response: unknown) =>
    this.signedIn(
      await this.request<SignInResponse>("POST", "/v1/auth/passkey", { challengeId, response }),
    );
  completeSecondStep = async (mfaToken: string, response: unknown) =>
    this.signedIn(
      await this.request<SignInResponse>("POST", "/v1/auth/passkey/second-step", {
        mfaToken,
        response,
      }),
    );
  security = () => this.request<SecurityDto>("GET", "/v1/me/security");
  passkeyRegistrationOptions = () =>
    this.request<PasskeyChallengeDto>("POST", "/v1/me/passkeys/options");
  addPasskey = (challengeId: string, response: unknown, name?: string) =>
    this.request<PasskeyDto>("POST", "/v1/me/passkeys", {
      challengeId,
      response,
      ...(name ? { name } : {}),
    });
  renamePasskey = (id: string, name: string) =>
    this.request<undefined>("PATCH", `/v1/me/passkeys/${id}`, { name });
  removePasskey = (id: string) => this.request<undefined>("DELETE", `/v1/me/passkeys/${id}`);
  setRequirePasskey = (requirePasskey: boolean) =>
    this.request<undefined>("PUT", "/v1/me/security", { requirePasskey });
  stepUpOptions = () => this.request<PasskeyChallengeDto>("POST", "/v1/me/step-up/options");
  stepUp = async (challengeId: string, response: unknown) => {
    await this.request("POST", "/v1/me/step-up", { challengeId, response });
  };
  signOut = async () => {
    try {
      await this.request("POST", "/v1/auth/logout", {});
    } finally {
      this.accessToken = null;
    }
  };

  // --- me -----------------------------------------------------------------------------------------

  me = () => this.request<MeDto>("GET", "/v1/me");
  updateProfile = (displayName: string) =>
    this.request<UserDto>("PATCH", "/v1/me", { displayName });
  profile = () => this.request<ProfileDto>("GET", "/v1/me/profile");
  savePersonal = (patch: PersonalInput) =>
    this.request<ProfileDto>("PATCH", "/v1/me/profile", patch);
  uploadAvatar = (photo: Blob) => {
    const form = new FormData();
    form.append("photo", photo, "photo.webp");
    return this.request<ProfileDto>("PUT", "/v1/me/avatar", form);
  };
  removeAvatar = () => this.request<ProfileDto>("DELETE", "/v1/me/avatar");
  avatarUrl = async (version: string) => {
    let res = await this.raw("GET", `/v1/me/avatar?v=${encodeURIComponent(version)}`);
    if (res.status === 401 && (await this.refresh()))
      res = await this.raw("GET", `/v1/me/avatar?v=${encodeURIComponent(version)}`);
    return res.ok ? URL.createObjectURL(await res.blob()) : null;
  };
  changePassword = (input: { current?: string; password: string }) =>
    this.request<undefined>("POST", "/v1/me/password", input);
  updateSettings = (patch: SettingsInput) =>
    this.request<AthleteSettings>("PATCH", "/v1/me/settings", patch);
  addRole = async (role: "athlete" | "coach") =>
    (await this.request<{ roles: string[] }>("PUT", `/v1/me/roles/${role}`)).roles;
  removeRole = async (role: "athlete" | "coach") =>
    (await this.request<{ roles: string[] }>("DELETE", `/v1/me/roles/${role}`)).roles;
  sessions = () => this.request<SessionDto[]>("GET", "/v1/me/sessions");
  revokeSession = (id: string) => this.request<undefined>("DELETE", `/v1/me/sessions/${id}`);
  revokeOtherSessions = async () =>
    (await this.request<{ revoked: number }>("POST", "/v1/me/sessions/revoke-others")).revoked;
  unlinkIdentity = (id: string) => this.request<IdentityDto[]>("DELETE", `/v1/me/identities/${id}`);
  startEmailLink = async (email: string, locale: string) => {
    await this.request("POST", "/v1/me/identities/email/start", { email, locale });
  };
  verifyEmailLink = (token: string) =>
    this.request<IdentityDto[]>("POST", "/v1/me/identities/email/verify", { token });
  deleteAccount = async () => {
    await this.request("DELETE", "/v1/me", { confirm: "DELETE" });
    this.accessToken = null;
  };

  // --- training -----------------------------------------------------------------------------------

  weather = (place: Place) => fetchWeather(place).catch(() => null);
  briefing = (date?: LocalDate) =>
    this.request<BriefingDto>("GET", date ? `/v1/me/briefing?date=${date}` : "/v1/me/briefing");
  saveMorningInput = (date: LocalDate, input: MorningInputDto) =>
    this.request<BriefingDto>("PUT", `/v1/me/wellness/${date}`, input);
  calendar = (from: LocalDate, to: LocalDate) =>
    this.request<CalendarDto>("GET", `/v1/me/calendar?from=${from}&to=${to}`);
  createPlan = (input: PlanInput) => this.request<PlanEntryDto>("POST", "/v1/me/plan", input);
  updatePlan = (id: string, patch: PlanPatch) =>
    this.request<PlanEntryDto>("PATCH", `/v1/me/plan/${id}`, patch);
  deletePlan = (id: string) => this.request<undefined>("DELETE", `/v1/me/plan/${id}`);
  activities = (from: LocalDate, to: LocalDate) =>
    this.request<ActivityDto[]>("GET", `/v1/me/activities?from=${from}&to=${to}`);
  activity = (id: string) => this.request<ActivityDetailDto>("GET", `/v1/me/activities/${id}`);
  importActivities = async (files: readonly File[]) => {
    const form = new FormData();
    for (const file of files) form.append("files", file, file.name);
    return (
      await this.request<{ results: ImportResultDto[] }>("POST", "/v1/me/activities/import", form)
    ).results;
  };
  goal = async () => (await this.request<GoalDto | undefined>("GET", "/v1/me/goal")) ?? null;
  saveGoal = (input: GoalInput) => this.request<GoalDto>("PUT", "/v1/me/goal", input);
  removeGoal = () => this.request<undefined>("DELETE", "/v1/me/goal");
  athleteGoal = async (athleteId: string) =>
    (await this.request<GoalDto | undefined>("GET", `/v1/coach/athletes/${athleteId}/goal`)) ??
    null;
  saveAthleteGoal = (athleteId: string, input: GoalInput) =>
    this.request<GoalDto>("PUT", `/v1/coach/athletes/${athleteId}/goal`, input);
  hrZones = () => this.request<HrZonesDto>("GET", "/v1/me/hr-zones");
  athleteHrZones = (athleteId: string) =>
    this.request<HrZonesDto>("GET", `/v1/coach/athletes/${athleteId}/hr-zones`);
  saveHrZones = (lowerBounds: number[], entered?: { basis: ZoneBasis; values: number[] }) =>
    this.request<HrZonesDto>("PUT", "/v1/me/hr-zones", { lowerBounds, ...entered });
  createActivity = (input: ManualActivityInput) =>
    this.request<{ activityId: string }>("POST", "/v1/me/activities", input);
  imports = () => this.request<ImportsSummaryDto>("GET", "/v1/me/imports");
  connections = () => this.request<ConnectionDto[]>("GET", "/v1/me/connections");
  connectPolar = () =>
    this.request<{ authorizeUrl: string }>("POST", "/v1/me/connections/polar", {});
  syncPolar = () =>
    this.request<{ stored: number; skipped: number; mornings: number }>(
      "POST",
      "/v1/me/connections/polar/sync",
      {},
    );
  disconnectPolar = () => this.request<undefined>("DELETE", "/v1/me/connections/polar");
  saveFeedback = (activityId: string, input: FeedbackInput) =>
    this.request<FeedbackDto>("PUT", `/v1/me/activities/${activityId}/feedback`, input);
  progress = (weeks: number) => this.request<ProgressDto>("GET", `/v1/me/progress?weeks=${weeks}`);
  coaches = () => this.request<CoachLinkDto[]>("GET", "/v1/me/coaches");
  acceptCoach = (linkId: string, scopes: ConsentScope[]) =>
    this.request<undefined>("POST", `/v1/me/coaches/${linkId}/accept`, { scopes });
  updateCoachScopes = (linkId: string, scopes: ConsentScope[]) =>
    this.request<undefined>("PUT", `/v1/me/coaches/${linkId}/scopes`, { scopes });
  endCoach = (linkId: string) => this.request<undefined>("DELETE", `/v1/me/coaches/${linkId}`);
  comments = () => this.request<CommentDto[]>("GET", "/v1/me/comments");
  postComment = (input: CommentInput) => this.request<CommentDto>("POST", "/v1/me/comments", input);

  // --- coach --------------------------------------------------------------------------------------

  coachAthletes = () => this.request<CoachAthleteDto[]>("GET", "/v1/coach/athletes");
  inviteAthlete = async (email: string) => {
    await this.request("POST", "/v1/coach/invites", { email });
  };
  structureWorkout = (text: string, locale: string) =>
    this.request<{ structure: WorkoutStructure | null }>("POST", "/v1/workouts/structure", {
      text,
      locale,
    });
  coachAnalytics = () => this.request<AnalyticsSummaryDto[]>("GET", "/v1/coach/analytics");
  coachInsights = () => this.request<TeamInsightsDto>("GET", "/v1/coach/insights");
  adminOverview = () => this.request<AdminOverviewDto>("GET", "/v1/admin/overview");
  adminRevenue = () => this.request<AdminRevenueDto>("GET", "/v1/admin/revenue");
  adminAi = () => this.request<AdminAiDto>("GET", "/v1/admin/ai");
  briefingAi = (date?: LocalDate) =>
    this.request<AiAdviceDto>(
      "GET",
      date ? `/v1/me/briefing/ai?date=${date}` : "/v1/me/briefing/ai",
    );
  briefingAiFeedback = (date: LocalDate, value: 1 | -1 | null) =>
    this.request<undefined>("PUT", `/v1/me/briefing/ai/${date}/feedback`, { value });
  athleteAnalytics = (athleteId: string) =>
    this.request<AthleteAnalyticsDto>("GET", `/v1/coach/athletes/${athleteId}/analytics`);
  athleteActivity = (athleteId: string, id: string) =>
    this.request<ActivityDetailDto>("GET", `/v1/coach/athletes/${athleteId}/activities/${id}`);
  athleteCalendar = (athleteId: string, from: LocalDate, to: LocalDate) =>
    this.request<CalendarDto>(
      "GET",
      `/v1/coach/athletes/${athleteId}/calendar?from=${from}&to=${to}`,
    );
  athleteBriefing = (athleteId: string) =>
    this.request<BriefingDto>("GET", `/v1/coach/athletes/${athleteId}/briefing`);
  athleteProgress = (athleteId: string, weeks: number) =>
    this.request<ProgressDto>("GET", `/v1/coach/athletes/${athleteId}/progress?weeks=${weeks}`);
  createAthletePlan = (athleteId: string, input: PlanInput) =>
    this.request<PlanEntryDto>("POST", `/v1/coach/athletes/${athleteId}/plan`, input);
  updateAthletePlan = (athleteId: string, id: string, patch: PlanPatch) =>
    this.request<PlanEntryDto>("PATCH", `/v1/coach/athletes/${athleteId}/plan/${id}`, patch);
  deleteAthletePlan = (athleteId: string, id: string) =>
    this.request<undefined>("DELETE", `/v1/coach/athletes/${athleteId}/plan/${id}`);
  athleteComments = (athleteId: string) =>
    this.request<CommentDto[]>("GET", `/v1/coach/athletes/${athleteId}/comments`);
  postAthleteComment = (athleteId: string, input: CommentInput) =>
    this.request<CommentDto>("POST", `/v1/coach/athletes/${athleteId}/comments`, input);
  endAthlete = (athleteId: string) =>
    this.request<undefined>("DELETE", `/v1/coach/athletes/${athleteId}`);
}
