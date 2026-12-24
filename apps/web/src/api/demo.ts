import {
  activityInsights,
  analyticsRange,
  athleteAnalytics,
  buildDemoExercises,
  buildDemoLaps,
  buildDemoRoute,
  buildDemoTraining,
  buildDemoWeather,
  calendarView,
  coachViewer,
  demoDevice,
  feedbackAs,
  OWNER,
  type Viewer,
  coachRowRange,
  coachRowView,
  progressView,
  sortByAttention,
  teamInsights,
  type TeamInsightsDto,
  type AdminAiDto,
  type AdminOverviewDto,
  type AdminRevenueDto,
  type AiAdviceDto,
  type PasskeyChallengeDto,
  type PasskeyDto,
  type SecurityDto,
  type ActivityDetailDto,
  type AnalyticsSummaryDto,
  type AthleteAnalyticsDto,
  type ActivityDto,
  type CalendarDto,
  type CoachAthleteDto,
  type CommentDto,
  type ConsentScope,
  type DemoLocale,
  type FeedbackDto,
  type IdentityDto,
  type MeDto,
  type PlanEntryDto,
  type SessionDto,
  buildBriefing,
  wellnessRecordsOf,
  wellnessSeries,
  type BriefingDto,
  type MorningInputDto,
  importOutcome,
  goalView,
  type GoalDto,
  hrZonesView,
  HR_ZONE_COLORS,
  manualZones,
  type HrZonesDto,
  type ProfileDto,
  ENTERED_MARK,
  type ManualActivityInput,
  type ConnectionDto,
  type ImportResultDto,
  type ImportsSummaryDto,
} from "@activen/contracts";
import {
  zonesFromLowerBounds,
  type HrZoneProfile,
  addDays,
  DEFAULT_ATHLETE_SETTINGS,
  localDateOf,
  parseWorkout,
  sessionIntensity,
  type Activity,
  type ActivityDetail,
  type AthleteSettings,
  type LocalDate,
  type WellnessRecord,
  personalProblems,
  pickSourced,
  type PersonalProfile,
  type VendorProfile,
  type ZoneBasis,
  entitlements,
  PLAN_PRICE_CENTS,
  type Subscription,
} from "@activen/domain";
import { createTranslator, type MessageKey } from "@activen/i18n";
import {
  ApiError,
  type Api,
  type CommentInput,
  type FeedbackInput,
  type GoalInput,
  type PlanInput,
  type PersonalInput,
  type PlanPatch,
  type SettingsInput,
} from "./api.js";
import { demoAiText } from "./demo-ai.js";
import { demoAdminAi, demoAdminOverview, demoAdminRevenue } from "./demo-admin.js";
import type { Place } from "../lib/location.js";

type Persona = "athlete" | "coach" | "admin";

interface DemoAthlete {
  id: string;
  name: string;
  email: string;
  settings: AthleteSettings;
  entries: PlanEntryDto[];
  activities: Activity[];
  feedback: Map<string, FeedbackDto>;
  /** Vendor records (the demo watch is a Garmin) plus what was typed in the morning. */
  wellness: WellnessRecord[];
  /** Relationship with the coach Ана. */
  link: { id: string; status: "active" | "invited"; scopes: ConsentScope[] } | null;
  comments: CommentDto[];
  /** Heart-rate zone versions; the demo watch (Garmin) sent one at the start of the year. */
  zoneProfiles?: HrZoneProfile[];
  /** Undefined until first read: then the seeded goal (or null). */
  goal?: GoalRowDemo | null;
  /** Personal data entered in the demo, and the photo (a blob URL kept for this visit). */
  personal?: PersonalProfile;
  avatar?: { version: string; url: string } | null;
  passwordSet?: boolean;
  /** The demo athlete tries Plan (14-day trial); undefined = the default trial. */
  subscriptions?: Subscription[];
  /** Feedback on the demo AI advice, per morning. */
  aiFeedback?: Map<LocalDate, 1 | -1>;
}

/** What the demo watch (a Garmin) reports about the signed-in athlete. */
const DEMO_GARMIN_PROFILE: VendorProfile = {
  vendor: "garmin",
  givenName: null,
  familyName: null,
  birthDate: "1988-04-17",
  sex: "male",
  heightCm: 179,
  weightKg: 73.4,
  maxHeartRate: 186,
  restingHeartRate: 48,
};

interface GoalRowDemo {
  text: string;
  raceDate: LocalDate | null;
  setBy: { id: string; name: string } | null;
  updatedAt: string;
}

/** Goals the demo athletes start with (in Macedonian; English demo keeps the same words). */
const DEMO_GOALS: Record<string, { text: string; weeks: number; byCoach: boolean }> = {
  "demo-vlatko": { text: "Полумаратон за 1:45", weeks: 20, byCoach: false },
  "demo-mila": { text: "Маратон за 3:30", weeks: 22, byCoach: true },
  "demo-jovana": { text: "10k за 45 min", weeks: 8, byCoach: true },
  "demo-stefan": { text: "Трејл 25 km без пешачење", weeks: 12, byCoach: false },
};

const COACH = { id: "demo-ana", name: "Ана Стојанова", email: "ana.coach@example.com" };
const ROSTER: {
  id: string;
  name: string;
  seed: number;
  skipRate: number;
  heavyDay: boolean;
  weekShift: number;
}[] = [
  {
    id: "demo-vlatko",
    name: "Влатко Петревски",
    seed: 7,
    skipRate: 0.08,
    heavyDay: true,
    weekShift: 0,
  },
  {
    id: "demo-mila",
    name: "Мила Стојковска",
    seed: 11,
    skipRate: 0.05,
    heavyDay: false,
    weekShift: 1,
  },
  {
    id: "demo-petar",
    name: "Петар Костов",
    seed: 23,
    skipRate: 0.45,
    heavyDay: false,
    weekShift: 2,
  },
  {
    id: "demo-jovana",
    name: "Јована Трајковска",
    seed: 31,
    skipRate: 0.02,
    heavyDay: false,
    weekShift: 6,
  },
  {
    id: "demo-stefan",
    name: "Стефан Димитров",
    seed: 41,
    skipRate: 0.1,
    heavyDay: true,
    weekShift: 3,
  },
  {
    id: "demo-marija",
    name: "Марија Лазарова",
    seed: 53,
    skipRate: 0.1,
    heavyDay: false,
    weekShift: 1,
  },
];
const EN_NAMES: Record<string, string> = {
  "demo-ana": "Ana Stojanova",
  "demo-vlatko": "Vlatko Petrevski",
  "demo-mila": "Mila Stojkovska",
  "demo-petar": "Petar Kostov",
  "demo-jovana": "Jovana Trajkovska",
  "demo-stefan": "Stefan Dimitrov",
  "demo-marija": "Marija Lazarova",
};

const THREAD = {
  mk: [
    {
      from: "coach",
      days: 4,
      body: "Одлична недела! Во сабота долгото го држиме на 5:20/km, без брзање на крајот.",
    },
    { from: "athlete", days: 3, body: "Супер, ќе пробам. Дали гелот на 15 km е во ред?" },
    {
      from: "coach",
      days: 3,
      body: "Да — на 12 и на 20 km. Пробај го истиот гел што ќе го користиш на трката.",
    },
    {
      from: "athlete",
      days: 1,
      body: "Вчерашното лесно трчање беше тешко, нозете тешки од почеток. Спиев лошо.",
    },
  ],
  en: [
    {
      from: "coach",
      days: 4,
      body: "Great week! On Saturday keep the long run at 5:20/km, no rushing at the end.",
    },
    { from: "athlete", days: 3, body: "Great, will do. Is a gel at 15 km fine?" },
    {
      from: "coach",
      days: 3,
      body: "Yes — at 12 and 20 km. Use the same gel you'll take in the race.",
    },
    {
      from: "athlete",
      days: 1,
      body: "Yesterday's easy run felt hard, heavy legs from the start. Slept badly.",
    },
  ],
} as const;

const STORAGE_KEY = "activen.demo.persona";
const storage = {
  get: () => {
    try {
      const v = sessionStorage.getItem(STORAGE_KEY);
      return v === "athlete" || v === "coach" ? v : null;
    } catch {
      return null;
    }
  },
  set: (v: Persona | null) => {
    try {
      if (v) sessionStorage.setItem(STORAGE_KEY, v);
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage unavailable (private mode, sandbox): the demo still works for this page view */
    }
  },
};

/**
 * In-memory sample data with the same rules as the server (domain matching, shared view builders),
 * so screens can be reviewed without an account or a connected device. Nothing leaves the browser.
 */
async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** "Трчање" / "Run" for an uploaded file without a name. */
function demoTypeName(locale: DemoLocale, type: string): string {
  const { t } = createTranslator(locale);
  return t(`activityType.${type}` as MessageKey);
}

/**
 * The demo watch's mornings. One coached athlete with a demanding session today slept badly
 * (5 h, pulse up), so the coach sees "needs attention".
 */
function demoMornings(
  list: Parameters<typeof wellnessRecordsOf>[0],
  today: LocalDate,
  badNight: boolean,
  /** The watch measured pulse and HRV but recorded no sleep (worn loose, charged overnight). */
  missedNight = false,
): WellnessRecord[] {
  const records = wellnessRecordsOf(list, "garmin");
  if (missedNight)
    return records.map((r) =>
      r.calendarDate === today
        ? { ...r, sleepScore: null, sleepDurationInSeconds: null, vendorReadiness: null }
        : r,
    );
  if (!badNight) return records;
  return records.map((r) =>
    r.calendarDate === today
      ? {
          ...r,
          sleepScore: 38,
          sleepDurationInSeconds: 5 * 3600,
          restingHeartRate: (r.restingHeartRate ?? 48) + 8,
          lastNightHrvMs: Math.round((r.lastNightHrvMs ?? 60) * 0.7),
        }
      : r,
  );
}

export class DemoApi implements Api {
  readonly mode = "demo" as const;
  private persona: Persona | null = null;
  private athletes = new Map<string, DemoAthlete>();
  private coachRoles: ("athlete" | "coach")[] = ["athlete", "coach"];
  private athleteRoles: ("athlete" | "coach")[] = ["athlete"];
  /** The coach's own training (coaches train too). */
  private coachSelf: DemoAthlete | null = null;
  private seq = 0;
  /** Simulated passkeys (no WebAuthn in the demo): the operator has one, others none. */
  private demoSecurity: {
    passkeys: PasskeyDto[];
    requirePasskey: boolean;
    verifiedAt: string | null;
    createdAt: string;
    events: SecurityDto["events"];
  } | null = null;
  /** Simulated Polar connection (the demo has no server to receive Polar's callback). */
  private polarConnectedAt: string | null = null;
  /** Laps, route and device of activities imported from files in this session. */
  private imported = new Map<string, ActivityDetail>();
  /** Upload attempts in this session, newest first (with the file hash for duplicates). */
  private uploads: (ImportsSummaryDto["recent"][number] & {
    sha256: string | null;
    activityId: string | null;
  })[] = [];

  constructor(
    private readonly locale: () => DemoLocale = () => "mk",
    private readonly now: () => Date = () => new Date(),
  ) {}

  private today(): LocalDate {
    return localDateOf(this.now().toISOString(), "Europe/Skopje");
  }

  private id(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq.toString(36)}`;
  }

  private name(id: string, fallback: string): string {
    return this.locale() === "en" ? (EN_NAMES[id] ?? fallback) : fallback;
  }

  private build(): void {
    const today = this.today();
    const locale = this.locale();
    this.athletes.clear();
    let badNightGiven = false;
    for (const [i, r] of ROSTER.entries()) {
      const demo = buildDemoTraining({
        today,
        locale,
        seed: r.seed,
        skipRate: r.skipRate,
        heavyDay: r.heavyDay,
        weekShift: r.weekShift,
        // 12 weeks of analytics plus 6 weeks to warm up the fitness curve.
        weeksBack: 18,
      });
      // The first coached athlete (not the signed-in one) with a hard or long session today.
      const badNight =
        i > 0 &&
        !badNightGiven &&
        demo.planEntries.some(
          (e) =>
            e.calendarDate === today &&
            ["hard", "long"].includes(sessionIntensity({ ...e, structure: null })),
        );
      if (badNight) badNightGiven = true;
      const activities: Activity[] = demo.activities.map(({ vendor, externalId, ...a }) => ({
        ...a,
        id: `${r.id}-${externalId}`,
        athleteId: r.id,
        source: { vendor, externalId },
        deleted: false,
      }));
      const feedback = new Map<string, FeedbackDto>(
        demo.feedback.map((f) => [
          `${r.id}-${f.externalId}`,
          {
            perceivedEffort: f.perceivedEffort,
            feel: f.feel,
            comment: f.comment,
            // The demo watch asks after each workout; a comment means it was entered in ActiveN.
            source: f.comment ? ("athlete" as const) : ("device" as const),
            updatedAt: this.now().toISOString(),
          },
        ]),
      );
      const athlete: DemoAthlete = {
        id: r.id,
        name: this.name(r.id, r.name),
        email: `${r.id.replace("demo-", "")}@example.com`,
        settings: { ...DEFAULT_ATHLETE_SETTINGS, locale },
        entries: demo.planEntries.map(({ key, ...e }) => ({
          ...e,
          // The coach accepted the structure of the interval sessions.
          structure: e.description.includes("×") ? parseWorkout(e.description) : null,
          id: `${r.id}-${key}`,
          athleteId: r.id,
          version: 1,
        })),
        activities,
        feedback,
        // The signed-in demo athlete's watch missed last night, so the sleep entry shows.
        wellness: demoMornings(demo.wellness, today, badNight, i === 0),
        link: {
          id: `link-${r.id}`,
          status: "active",
          // Марија shares only the plan and messages — the coach sees "not shared".
          scopes: i === 5 ? ["comments"] : ["activities", "sleep_recovery", "comments"],
        },
        comments: [],
      };
      if (i === 0) {
        // Leave the most recent session (without a comment) unrated: Today asks for a check-in.
        const latest = [...activities]
          .sort((x, y) => y.startTimeInSeconds - x.startTimeInSeconds)
          .find((x) => !feedback.get(x.id)?.comment);
        if (latest) feedback.delete(latest.id);
      }
      if (i === 0)
        athlete.comments = THREAD[locale]
          .map((m, n) => ({
            id: `c-${n}`,
            athleteId: r.id,
            authorId: m.from === "coach" ? COACH.id : r.id,
            authorName: m.from === "coach" ? this.name(COACH.id, COACH.name) : athlete.name,
            activityId: null,
            planEntryId: null,
            body: m.body,
            createdAt: new Date(
              this.now().getTime() - m.days * 86_400_000 + n * 60_000,
            ).toISOString(),
          }))
          .reverse();
      this.athletes.set(r.id, athlete);
    }
    const invited: DemoAthlete = {
      id: "demo-nikola",
      name: locale === "en" ? "Nikola Ristov" : "Никола Ристов",
      email: "nikola@example.com",
      settings: { ...DEFAULT_ATHLETE_SETTINGS },
      entries: [],
      activities: [],
      feedback: new Map(),
      wellness: [],
      link: { id: "link-demo-nikola", status: "invited", scopes: [] },
      comments: [],
    };
    this.athletes.set(invited.id, invited);
    const own = buildDemoTraining({
      today,
      locale,
      seed: 99,
      skipRate: 0.2,
      weeksBack: 6,
      heavyDay: false,
    });
    this.coachSelf = {
      id: COACH.id,
      name: this.name(COACH.id, COACH.name),
      email: COACH.email,
      settings: { ...DEFAULT_ATHLETE_SETTINGS, locale },
      entries: own.planEntries.map(({ key, ...e }) => ({
        ...e,
        id: `${COACH.id}-${key}`,
        athleteId: COACH.id,
        version: 1,
      })),
      activities: own.activities.map(({ vendor, externalId, ...a }) => ({
        ...a,
        id: `${COACH.id}-${externalId}`,
        athleteId: COACH.id,
        source: { vendor, externalId },
        deleted: false,
      })),
      feedback: new Map(),
      wellness: wellnessRecordsOf(own.wellness, "garmin"),
      link: null,
      comments: [],
    };
  }

  /** The signed-in person's own training data. */
  private me_(): DemoAthlete {
    const a = this.persona === "coach" ? this.coachSelf : this.athletes.get("demo-vlatko");
    if (!this.persona || !a) throw new ApiError(401, "Not signed in", "invalid");
    return a;
  }

  /** What the signed-in coach may see of this athlete (same rules as the server). */
  private viewerOf(a: DemoAthlete): Viewer {
    return coachViewer(a.link?.status === "active" ? a.link.scopes : []);
  }

  private athlete(id: string): DemoAthlete {
    const a = this.athletes.get(id);
    if (!a || a.link?.status !== "active") throw new ApiError(404, "Athlete not found");
    return a;
  }

  private delay<T>(value: T): Promise<T> {
    return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 60));
  }

  // --- auth ---------------------------------------------------------------------------------------

  providers: Api["providers"] = () =>
    this.delay({ google: false, apple: false, email: false, password: true });
  restoreSession = async () => {
    // Already signed in this page view (the operator, opened directly from screens.html).
    if (this.persona) return true;
    const persona = storage.get();
    if (!persona) return false;
    await this.signInDemo(persona);
    return true;
  };
  signInDemo = async (persona: Persona) => {
    this.persona = persona;
    this.demoSecurity = null;
    storage.set(persona);
    this.build();
  };
  startEmailSignIn: Api["startEmailSignIn"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  verifyEmailSignIn: Api["verifyEmailSignIn"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  signInWithIdToken: Api["signInWithIdToken"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  /** The sign-in page opens the sample persona itself in the demo (`signInDemo`). */
  signInWithPassword: Api["signInWithPassword"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  /** Nothing is emailed in the demo; the page shows what would happen. */
  registerWithPassword: Api["registerWithPassword"] = async () => this.delay(undefined);
  confirmRegistration: Api["confirmRegistration"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  forgotPassword: Api["forgotPassword"] = async () => this.delay(undefined);
  resetPassword: Api["resetPassword"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  signOut = async () => {
    this.persona = null;
    storage.set(null);
  };

  // --- passkeys (simulated) -------------------------------------------------------------------------

  private sec() {
    if (!this.persona) throw new ApiError(401, "Not signed in", "invalid");
    this.demoSecurity ??= {
      passkeys:
        this.persona === "admin"
          ? [
              {
                id: "pk-demo-1",
                name: "MacBook (Touch ID)",
                createdAt: "2026-10-02T08:00:00.000Z",
                lastUsedAt: "2026-11-20T07:12:00.000Z",
                synced: true,
              },
            ]
          : [],
      requirePasskey: this.persona === "admin",
      verifiedAt: null,
      createdAt: this.now().toISOString(),
      events: [
        {
          action: "sign_in",
          details: { method: "google", device: "Chrome · macOS" },
          at: this.now().toISOString(),
        },
      ],
    };
    return this.demoSecurity;
  }
  private secEvent(
    action: SecurityDto["events"][number]["action"],
    details: SecurityDto["events"][number]["details"] = null,
  ) {
    this.sec().events.unshift({ action, details, at: this.now().toISOString() });
  }
  private demoChallenge(): PasskeyChallengeDto {
    return { challengeId: crypto.randomUUID(), options: { challenge: "demo" } };
  }
  passkeyOptions = async () => Promise.reject(new ApiError(501, "Not available in the demo"));
  signInWithPasskey: Api["signInWithPasskey"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  completeSecondStep: Api["completeSecondStep"] = async () =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  security = async (): Promise<SecurityDto> => {
    const s = this.sec();
    return this.delay({
      passkeys: s.passkeys,
      requirePasskey: s.requirePasskey,
      session: {
        amr: ["google", ...(s.verifiedAt ? ["passkey"] : [])],
        createdAt: s.createdAt,
        verifiedAt: s.verifiedAt,
      },
      events: s.events,
    });
  };
  passkeyRegistrationOptions = async () => this.delay(this.demoChallenge());
  addPasskey = async (_challengeId: string, _response: unknown, name?: string) => {
    const s = this.sec();
    const passkey: PasskeyDto = {
      id: `pk-${++this.seq}`,
      name: name?.trim() || "Passkey",
      createdAt: this.now().toISOString(),
      lastUsedAt: null,
      synced: true,
    };
    s.passkeys.push(passkey);
    s.verifiedAt = this.now().toISOString();
    this.secEvent("passkey_added", { name: passkey.name });
    return this.delay(passkey);
  };
  renamePasskey = async (id: string, name: string) => {
    const p = this.sec().passkeys.find((x) => x.id === id);
    if (!p) throw new ApiError(404, "Passkey not found");
    p.name = name.trim();
  };
  removePasskey = async (id: string) => {
    const s = this.sec();
    if (s.requirePasskey && s.passkeys.length === 1)
      throw new ApiError(409, "Turn off two-step sign-in before removing the last passkey");
    const p = s.passkeys.find((x) => x.id === id);
    s.passkeys = s.passkeys.filter((x) => x.id !== id);
    this.secEvent("passkey_removed", { name: p?.name ?? "" });
  };
  setRequirePasskey = async (on: boolean) => {
    const s = this.sec();
    if (on && s.passkeys.length === 0) throw new ApiError(409, "Add a passkey first");
    s.requirePasskey = on;
    this.secEvent(on ? "require_passkey_on" : "require_passkey_off");
  };
  stepUpOptions = async () => {
    if (this.sec().passkeys.length === 0)
      throw new ApiError(409, "This account has no passkey yet");
    return this.delay(this.demoChallenge());
  };
  stepUp = async () => {
    this.sec().verifiedAt = this.now().toISOString();
  };

  // --- me -----------------------------------------------------------------------------------------

  me = async (): Promise<MeDto> => {
    const coach = this.persona === "coach";
    if (this.persona === "admin") {
      const a = this.me_();
      return this.delay({
        user: {
          id: "demo-admin",
          email: "ops@example.com",
          displayName: "ActiveN Ops",
          roles: ["admin"],
        },
        identities: [
          {
            id: "id-admin",
            provider: "google",
            email: "ops@example.com",
            createdAt: "2026-09-01T08:00:00.000Z",
          },
        ],
        settings: a.settings,
        entitlements: entitlements([], this.now().toISOString()),
      });
    }
    const a = this.me_();
    const identity: IdentityDto = {
      id: "id-1",
      provider: "google",
      email: coach ? COACH.email : a.email,
      createdAt: "2026-09-01T08:00:00.000Z",
    };
    return this.delay({
      user: {
        id: coach ? COACH.id : a.id,
        email: identity.email,
        displayName: a.name,
        roles: [...(coach ? this.coachRoles : this.athleteRoles)],
      },
      identities: [identity],
      settings: a.settings,
      entitlements: entitlements(coach ? [] : this.subscriptionsOf(a), this.now().toISOString()),
    });
  };
  /** The demo athlete is on day 3 of a Plan trial, so the AI advice can be tried. */
  private subscriptionsOf(a: DemoAthlete): Subscription[] {
    a.subscriptions ??= [
      {
        id: "demo-sub",
        userId: a.id,
        tier: "plan",
        coachId: null,
        priceCents: PLAN_PRICE_CENTS.month,
        interval: "month",
        status: "trialing",
        startedAt: new Date(this.now().getTime() - 3 * 86_400_000).toISOString(),
        trialEndsAt: new Date(this.now().getTime() + 11 * 86_400_000).toISOString(),
        currentPeriodEnd: new Date(this.now().getTime() + 11 * 86_400_000).toISOString(),
        canceledAt: null,
      },
    ];
    return a.subscriptions;
  }
  /**
   * The demo's AI advice: written from the same facts by a template (no AI in the demo), with
   * the same gates as the server: paid tier, switched on, today only.
   */
  private aiFor(a: DemoAthlete, b: BriefingDto): AiAdviceDto {
    const none = (status: AiAdviceDto["status"]): AiAdviceDto => ({
      status,
      text: null,
      feedback: null,
    });
    if (!entitlements(this.subscriptionsOf(a), this.now().toISOString()).aiBriefing)
      return none("locked");
    if (!a.settings.aiBriefing) return none("off");
    if (b.calendarDate !== this.today() || (b.readiness.score === null && !b.planEntry))
      return none("unavailable");
    return {
      status: "ready",
      text: demoAiText(b, a.settings.locale === "en" ? "en" : "mk"),
      feedback: a.aiFeedback?.get(b.calendarDate) ?? null,
    };
  }
  briefingAi = async (date?: LocalDate) => {
    const a = this.me_();
    return this.delay(this.aiFor(a, this.briefingFor(a, date ?? this.today())));
  };
  briefingAiFeedback = async (date: LocalDate, value: 1 | -1 | null) => {
    const a = this.me_();
    a.aiFeedback ??= new Map();
    if (value === null) a.aiFeedback.delete(date);
    else a.aiFeedback.set(date, value);
    await this.delay(undefined);
  };
  adminRevenue = async (): Promise<AdminRevenueDto> => {
    this.adminGate();
    return this.delay(demoAdminRevenue(this.now()));
  };
  adminAi = async (): Promise<AdminAiDto> => {
    this.adminGate();
    return this.delay(demoAdminAi(this.now()));
  };
  private adminGate() {
    if (this.persona !== "admin") throw new ApiError(403, "Requires role: admin");
    const verified = this.sec().verifiedAt;
    if (!verified || this.now().getTime() - Date.parse(verified) > 12 * 3600_000)
      throw new ApiError(403, "Confirm with your passkey", "step_up_required");
  }
  updateProfile = async (displayName: string) => {
    this.me_().name = displayName.trim();
    return (await this.me()).user;
  };
  updateSettings = async (patch: SettingsInput) => {
    const clean = Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined),
    ) as Partial<AthleteSettings>;
    const a = this.me_();
    a.settings = { ...a.settings, ...clean };
    return (await this.me()).settings;
  };
  private roles(): ("athlete" | "coach")[] {
    return this.persona === "coach" ? this.coachRoles : this.athleteRoles;
  }
  addRole = async (role: "athlete" | "coach") => {
    const roles = this.roles();
    if (!roles.includes(role)) roles.push(role);
    return [...roles].sort();
  };
  removeRole = async (role: "athlete" | "coach") => {
    const roles = this.roles();
    if (roles.length > 1) roles.splice(roles.indexOf(role) >>> 0, roles.includes(role) ? 1 : 0);
    return [...roles].sort();
  };
  sessions = async (): Promise<SessionDto[]> =>
    this.delay([
      {
        id: "s-1",
        createdAt: this.now().toISOString(),
        lastUsedAt: this.now().toISOString(),
        expiresAt: this.now().toISOString(),
        userAgent: typeof navigator === "undefined" ? null : navigator.userAgent,
        current: true,
      },
    ]);
  revokeSession = async () => undefined;
  revokeOtherSessions = async () => 0;
  unlinkIdentity = async () =>
    Promise.reject(new ApiError(409, "The last sign-in method cannot be removed"));
  startEmailLink = async (_email: string, _locale: string): Promise<void> =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  verifyEmailLink = async (_token: string): Promise<IdentityDto[]> =>
    Promise.reject(new ApiError(501, "Not available in the demo"));
  deleteAccount = async () => {
    await this.signOut();
  };

  // --- training -----------------------------------------------------------------------------------

  private calendarFor(
    a: DemoAthlete,
    from: LocalDate,
    to: LocalDate,
    viewer: Viewer = OWNER,
  ): CalendarDto {
    return calendarView({
      athleteId: a.id,
      from,
      to,
      entries: a.entries
        .filter((e) => e.calendarDate >= from && e.calendarDate <= to)
        .sort((x, y) => x.calendarDate.localeCompare(y.calendarDate) || x.sequence - y.sequence),
      activities: viewer.activities
        ? a.activities
            .filter((x) => x.calendarDate >= from && x.calendarDate <= to)
            .sort((x, y) => x.startTimeInSeconds - y.startTimeInSeconds)
        : [],
      overrides: [],
      feedback: new Map([...a.feedback].map(([id, f]) => [id, feedbackAs(f, viewer)])),
      activitiesVisible: viewer.activities,
    });
  }

  private addPlan(a: DemoAthlete, input: PlanInput): PlanEntryDto {
    const entry: PlanEntryDto = {
      id: this.id("plan"),
      athleteId: a.id,
      calendarDate: input.calendarDate,
      kind: input.kind,
      description: input.description.trim(),
      plannedActivityType: input.plannedActivityType ?? null,
      plannedDistanceInMeters: input.plannedDistanceInMeters ?? null,
      plannedDurationInSeconds: input.plannedDurationInSeconds ?? null,
      notes: input.notes ?? null,
      sequence: input.sequence ?? 0,
      structure: input.structure ?? null,
      version: 1,
    };
    a.entries.push(entry);
    return entry;
  }

  private patchPlan(a: DemoAthlete, id: string, patch: PlanPatch): PlanEntryDto {
    const entry = a.entries.find((e) => e.id === id);
    if (!entry) throw new ApiError(404, "Plan entry not found");
    if (entry.version !== patch.expectedVersion) throw new ApiError(409, "Plan entry changed");
    const { expectedVersion: _v, ...fields } = patch;
    Object.assign(
      entry,
      Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
      { version: entry.version + 1 },
    );
    return entry;
  }

  private removePlan(a: DemoAthlete, id: string): void {
    const before = a.entries.length;
    a.entries = a.entries.filter((e) => e.id !== id);
    if (a.entries.length === before) throw new ApiError(404, "Plan entry not found");
  }

  private addComment(a: DemoAthlete, authorId: string, input: CommentInput): CommentDto {
    const comment: CommentDto = {
      id: this.id("c"),
      athleteId: a.id,
      authorId,
      authorName: authorId === COACH.id ? this.name(COACH.id, COACH.name) : a.name,
      activityId: input.activityId ?? null,
      planEntryId: input.planEntryId ?? null,
      body: input.body.trim(),
      createdAt: this.now().toISOString(),
    };
    a.comments.unshift(comment);
    return comment;
  }

  weather = async (place?: Place) => {
    const w = buildDemoWeather();
    return this.delay(place?.name ? { ...w, location: { ...w.location, name: place.name } } : w);
  };
  briefing = async (date?: LocalDate) => {
    const a = this.me_();
    const b = this.briefingFor(a, date ?? this.today());
    return this.delay({ ...b, ai: this.aiFor(a, b) });
  };
  saveMorningInput = async (date: LocalDate, input: MorningInputDto) => {
    const a = this.me_();
    const today = this.today();
    if (date > today || date < addDays(today, -7))
      throw new ApiError(422, "The morning input is for today or at most 7 days back");
    a.wellness = a.wellness.filter((w) => !(w.calendarDate === date && w.source === "manual"));
    if (input.sleepDurationInSeconds !== null || input.sleepQuality !== null)
      a.wellness.push({
        calendarDate: date,
        source: "manual",
        sleepDurationInSeconds: input.sleepDurationInSeconds,
        sleepScore: null,
        sleepQuality: input.sleepQuality,
        restingHeartRate: null,
        lastNightHrvMs: null,
        vendorReadiness: null,
      });
    return this.delay(this.briefingFor(a, date));
  };
  calendar = async (from: LocalDate, to: LocalDate) =>
    this.delay(this.calendarFor(this.me_(), from, to));
  createPlan = async (input: PlanInput) => this.delay(this.addPlan(this.me_(), input));
  updatePlan = async (id: string, patch: PlanPatch) =>
    this.delay(this.patchPlan(this.me_(), id, patch));
  deletePlan = async (id: string) => this.removePlan(this.me_(), id);
  activities = async (from: LocalDate, to: LocalDate) =>
    this.delay(
      this.calendarFor(this.me_(), from, to).activities.sort(
        (x, y) => y.startTimeInSeconds - x.startTimeInSeconds,
      ),
    );
  activity = async (id: string) => this.delay(this.detailFor(this.me_(), id, OWNER));

  /** Same rules as the server: coaches see routes and comments only with consent. */
  private detailFor(a: DemoAthlete, id: string, viewer: Viewer): ActivityDetailDto {
    const found = a.activities.find((x) => x.id === id);
    if (!found) throw new ApiError(404, "Activity not found");
    const day = this.calendarFor(a, found.calendarDate, found.calendarDate, viewer);
    const link = day.links.find((l) => l.activityId === id);
    const planEntry = day.entries.find((e) => e.id === link?.planEntryId) ?? null;
    const outdoors = found.distanceInMeters && found.activityType !== "TREADMILL_RUNNING";
    const file = this.imported.get(id);
    if (file)
      return {
        activity: day.activities.find((x) => x.id === id) as ActivityDto,
        laps: file.laps.map((l, index) => ({
          index: index + 1,
          intensity: l.intensity,
          startOffsetInSeconds: l.startOffsetInSeconds,
          durationInSeconds: l.durationInSeconds,
          distanceInMeters: l.distanceInMeters,
          averageHeartRateInBeatsPerMinute: l.averageHeartRateInBeatsPerMinute,
          maxHeartRateInBeatsPerMinute: l.maxHeartRateInBeatsPerMinute,
        })),
        exercises: file.exercises,
        device: {
          vendor: "manual",
          deviceName: file.device?.deviceName ?? null,
          heartRateSensor: file.device?.heartRateSensor ?? null,
          heartRateSensorName: null,
        },
        route: viewer.location && file.route ? { points: file.route } : null,
        planEntry,
        comments: viewer.comments ? a.comments.filter((c) => c.activityId === id) : [],
        insights: activityInsights(found, a.activities, planEntry),
      };
    return {
      activity: day.activities.find((x) => x.id === id) as ActivityDto,
      laps: buildDemoLaps(found, planEntry?.description ?? null),
      exercises:
        found.activityType === "STRENGTH_TRAINING"
          ? buildDemoExercises(found.startTimeInSeconds)
          : [],
      device: demoDevice(found),
      route:
        viewer.location && outdoors
          ? buildDemoRoute(found.distanceInMeters ?? 0, found.startTimeInSeconds)
          : null,
      planEntry,
      comments: viewer.comments ? a.comments.filter((c) => c.activityId === id) : [],
      insights: activityInsights(found, a.activities, planEntry),
    };
  }
  /** Reads the files in the browser with the same importers and rules as the server. */
  importActivities = async (files: readonly File[]): Promise<ImportResultDto[]> => {
    const { parseActivityFile, ImportError, simplifyRoute, trackOf } =
      await import("@activen/importers");
    const a = this.me_();
    const results: ImportResultDto[] = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      const empty = {
        fileName: file.name,
        activityId: null,
        activityName: null,
        activityType: null,
        calendarDate: null,
        mergedWith: null,
        error: null,
      };
      const record = (
        status: "imported" | "duplicate" | "failed",
        activityId: string | null,
        error: string | null = null,
      ) =>
        this.uploads.unshift({
          fileName: file.name,
          status,
          error,
          createdAt: this.now().toISOString(),
          sha256: status === "imported" ? sha256 : null,
          activityId,
        });
      const summary = (x: Activity) => ({
        activityId: x.id,
        activityName: x.activityName,
        activityType: x.activityType,
        calendarDate: x.calendarDate,
      });
      const sameFile = this.uploads.find((u) => u.sha256 === sha256);
      const known = sameFile && a.activities.find((x) => x.id === sameFile.activityId);
      if (known) {
        record("duplicate", known.id);
        results.push({ ...empty, ...summary(known), status: "duplicate" });
        continue;
      }
      let parsed;
      try {
        parsed = parseActivityFile(bytes);
      } catch (err) {
        const code = err instanceof ImportError ? err.code : "corrupt";
        record("failed", null, code);
        results.push({ ...empty, status: "failed", error: code });
        continue;
      }
      const outcome = importOutcome(
        parsed,
        a.activities.filter(
          (x) => Math.abs(x.startTimeInSeconds - parsed.startTimeInSeconds) <= 3600,
        ),
      );
      if (outcome.kind !== "new" && outcome.kind !== "replaces") {
        record(outcome.kind === "duplicate" ? "duplicate" : "imported", outcome.activity.id);
        results.push({
          ...empty,
          ...summary(outcome.activity),
          status: outcome.kind,
          mergedWith: outcome.kind === "merged" ? outcome.activity.source.vendor : null,
        });
        continue;
      }
      const offset = parsed.startTimeOffsetInSeconds ?? 3600;
      const activity: Activity = {
        id: this.id("upload"),
        athleteId: a.id,
        source: { vendor: "manual", externalId: sha256 },
        activityName: parsed.activityName ?? demoTypeName(this.locale(), parsed.activityType),
        activityType: parsed.activityType,
        calendarDate: localDateOf(
          new Date((parsed.startTimeInSeconds + offset) * 1000).toISOString(),
          "UTC",
        ),
        startTimeInSeconds: parsed.startTimeInSeconds,
        startTimeOffsetInSeconds: offset,
        distanceInMeters: parsed.distanceInMeters,
        durationInSeconds: parsed.durationInSeconds,
        movingDurationInSeconds: parsed.movingDurationInSeconds,
        totalElevationGainInMeters: parsed.totalElevationGainInMeters,
        trainingLoad: parsed.trainingLoad,
        averageHeartRateInBeatsPerMinute: parsed.averageHeartRateInBeatsPerMinute,
        maxHeartRateInBeatsPerMinute: parsed.maxHeartRateInBeatsPerMinute,
        averagePowerInWatts: parsed.averagePowerInWatts,
        activeKilocalories: parsed.activeKilocalories,
        gearName: null,
        isRace: false,
        deleted: false,
      };
      const track = trackOf(parsed.streams);
      this.imported.set(activity.id, {
        laps: parsed.laps,
        streams: null,
        route: track.length > 1 ? simplifyRoute(track) : null,
        device: parsed.device,
        exercises: parsed.exercises,
      });
      a.activities.push(activity);
      if (outcome.kind === "replaces") {
        // The file takes the place of the workout entered by hand and keeps its check-in.
        const fb = a.feedback.get(outcome.activity.id);
        if (fb?.source === "athlete") a.feedback.set(activity.id, fb);
        a.activities = a.activities.filter((x) => x.id !== outcome.activity.id);
      }
      record("imported", activity.id);
      results.push({ ...empty, ...summary(activity), status: "imported" });
    }
    return this.delay(results);
  };
  hrZones = async (): Promise<HrZonesDto> => {
    const a = this.me_();
    return this.delay(
      hrZonesView(this.zoneProfilesOf(a), this.today(), a.settings, this.vendorProfilesOf(a)),
    );
  };
  private vendorProfilesOf(a: DemoAthlete): VendorProfile[] {
    const [first, ...rest] = a.name.split(" ");
    return a.id === COACH.id
      ? []
      : [{ ...DEMO_GARMIN_PROFILE, givenName: first ?? null, familyName: rest.join(" ") || null }];
  }
  profile = async (): Promise<ProfileDto> => {
    const a = this.me_();
    const own = a.personal ?? {
      givenName: null,
      familyName: null,
      sex: null,
      heightCm: null,
      weightKg: null,
    };
    const vendors = this.vendorProfilesOf(a);
    const pick = <T>(value: T | null, get: (v: VendorProfile) => T | null) =>
      pickSourced(value, vendors, a.settings.sourcePriority, get);
    return this.delay({
      givenName: pick(own.givenName, (v) => v.givenName),
      familyName: pick(own.familyName, (v) => v.familyName),
      birthDate: pick(a.settings.birthDate, (v) => v.birthDate),
      sex: pick(own.sex, (v) => v.sex),
      heightCm: pick(own.heightCm, (v) => v.heightCm),
      weightKg: pick(own.weightKg, (v) => v.weightKg),
      avatar: a.avatar?.version ?? null,
      hasPassword: a.passwordSet ?? false,
    });
  };
  savePersonal = async (patch: PersonalInput): Promise<ProfileDto> => {
    const a = this.me_();
    const { displayName, birthDate, ...rest } = patch;
    if (displayName !== undefined) a.name = displayName.trim();
    if (birthDate !== undefined) a.settings = { ...a.settings, birthDate };
    const clean = Object.fromEntries(
      Object.entries(rest).filter(([, v]) => v !== undefined),
    ) as Partial<PersonalProfile>;
    if (personalProblems({ ...clean, birthDate: birthDate ?? null }).length)
      throw new ApiError(422, "Invalid profile data");
    a.personal = {
      ...(a.personal ?? {
        givenName: null,
        familyName: null,
        sex: null,
        heightCm: null,
        weightKg: null,
      }),
      ...clean,
    };
    return this.profile();
  };
  uploadAvatar = async (photo: Blob): Promise<ProfileDto> => {
    const a = this.me_();
    if (a.avatar) URL.revokeObjectURL(a.avatar.url);
    a.avatar = { version: Date.now().toString(16), url: URL.createObjectURL(photo) };
    return this.profile();
  };
  removeAvatar = async (): Promise<ProfileDto> => {
    const a = this.me_();
    if (a.avatar) URL.revokeObjectURL(a.avatar.url);
    a.avatar = null;
    return this.profile();
  };
  avatarUrl = async (version: string) => {
    const a = this.me_();
    return a.avatar?.version === version ? a.avatar.url : null;
  };
  changePassword = async (input: { current?: string; password: string }) => {
    const a = this.me_();
    if (a.passwordSet && !input.current) throw new ApiError(401, "invalid_credentials");
    a.passwordSet = true;
    await this.delay(undefined);
  };
  saveHrZones = async (
    lowerBounds: number[],
    entered?: { basis: ZoneBasis; values: number[] },
  ): Promise<HrZonesDto> => {
    const a = this.me_();
    const profiles = this.zoneProfilesOf(a);
    const version = profiles.filter((p) => p.source === "manual").length + 1;
    a.zoneProfiles = [
      ...profiles,
      {
        id: this.id("zones"),
        athleteId: a.id,
        source: "manual",
        name: "ActiveN",
        version,
        effectiveFrom: this.today(),
        zones: manualZones(lowerBounds),
      },
    ];
    a.settings = {
      ...a.settings,
      hrZones: { mode: "manual" },
      ...(entered ? { zoneBasis: entered.basis, zoneValues: entered.values } : {}),
    };
    return this.hrZones();
  };
  private zoneProfilesOf(a: DemoAthlete): HrZoneProfile[] {
    a.zoneProfiles ??= [
      {
        id: `${a.id}-garmin-zones`,
        athleteId: a.id,
        source: "garmin",
        name: "Garmin",
        version: 1,
        effectiveFrom: "2026-01-01",
        // Garmin zones by lactate threshold heart rate (LTHR 165).
        zones: zonesFromLowerBounds([100, 129, 145, 158, 168], { colors: HR_ZONE_COLORS }),
      },
    ];
    return a.zoneProfiles;
  }
  createActivity = async (input: ManualActivityInput) => {
    const a = this.me_();
    const offset = zoneOffset(a.settings.timeZone, input.date, input.startTime);
    const local = Date.parse(`${input.date}T${input.startTime}:00Z`) / 1000;
    const activity: Activity = {
      id: this.id("entered"),
      athleteId: a.id,
      source: { vendor: "manual", externalId: `${a.id}${ENTERED_MARK}${this.id("e")}` },
      activityName: input.activityName ?? demoTypeName(this.locale(), input.activityType),
      activityType: input.activityType,
      calendarDate: input.date,
      startTimeInSeconds: local - offset,
      startTimeOffsetInSeconds: offset,
      distanceInMeters: input.distanceInMeters,
      durationInSeconds: input.durationInSeconds,
      movingDurationInSeconds: null,
      totalElevationGainInMeters: input.totalElevationGainInMeters,
      trainingLoad: null,
      averageHeartRateInBeatsPerMinute: input.averageHeartRateInBeatsPerMinute,
      maxHeartRateInBeatsPerMinute: input.maxHeartRateInBeatsPerMinute,
      averagePowerInWatts: input.averagePowerInWatts,
      activeKilocalories: input.activeKilocalories,
      gearName: null,
      isRace: false,
      deleted: false,
    };
    this.imported.set(activity.id, {
      laps: [],
      streams: null,
      route: null,
      device: { manufacturer: null, deviceName: null, heartRateSensor: null, creator: null },
      exercises: [],
    });
    a.activities.push(activity);
    if (input.perceivedEffort !== null || input.feel !== null || input.comment?.trim())
      a.feedback.set(activity.id, {
        perceivedEffort: input.perceivedEffort,
        feel: input.feel,
        comment: input.comment?.trim() || null,
        source: "athlete",
        updatedAt: this.now().toISOString(),
      });
    return this.delay({ activityId: activity.id });
  };
  imports = async (): Promise<ImportsSummaryDto> => {
    const done = this.uploads.filter((u) => u.status === "imported");
    return this.delay({
      imported: done.length,
      lastImportAt: done[0]?.createdAt ?? null,
      recent: this.uploads
        .slice(0, 10)
        .map(({ fileName, status, error, createdAt }) => ({ fileName, status, error, createdAt })),
    });
  };
  /** The demo cannot reach Polar: connecting is simulated (no workouts arrive). */
  connections = async (): Promise<ConnectionDto[]> =>
    this.delay([
      {
        vendor: "polar",
        available: true,
        connected: this.polarConnectedAt !== null,
        status: this.polarConnectedAt ? "active" : null,
        connectedAt: this.polarConnectedAt,
        lastSyncAt: this.polarConnectedAt,
        lastError: null,
      },
    ]);
  connectPolar = async () => {
    this.polarConnectedAt = this.now().toISOString();
    // Back to the profile, as Polar Flow would send the browser after approval.
    return this.delay({ authorizeUrl: "/profile?polar=connected" });
  };
  syncPolar = async () => this.delay({ stored: 0, skipped: 0, mornings: 0 });
  disconnectPolar = async () => {
    this.polarConnectedAt = null;
  };
  saveFeedback = async (activityId: string, input: FeedbackInput) => {
    const a = this.me_();
    const fb: FeedbackDto = {
      ...input,
      comment: input.comment?.trim() || null,
      source: "athlete",
      updatedAt: this.now().toISOString(),
    };
    a.feedback.set(activityId, fb);
    return this.delay(fb);
  };
  progress = async (weeks: number) =>
    this.delay(progressView(this.me_().activities, this.today(), weeks));
  coaches = async () => {
    const a = this.me_();
    if (!a.link) return this.delay([]);
    return this.delay([
      {
        linkId: a.link.id,
        coachId: COACH.id,
        coachName: this.name(COACH.id, COACH.name),
        status: a.link.status,
        scopes: [...a.link.scopes],
      },
    ]);
  };
  acceptCoach = async (_linkId: string, scopes: ConsentScope[]) => {
    const a = this.me_();
    if (a.link) a.link = { ...a.link, status: "active", scopes };
  };
  updateCoachScopes = async (_linkId: string, scopes: ConsentScope[]) => {
    const a = this.me_();
    if (a.link) a.link.scopes = [...scopes];
  };
  endCoach = async (_linkId?: string) => {
    this.me_().link = null;
  };
  comments = async () => this.delay(this.me_().comments);
  postComment = async (input: CommentInput) => {
    const a = this.me_();
    return this.delay(this.addComment(a, a.id, input));
  };

  // --- coach --------------------------------------------------------------------------------------

  private analyticsFor(a: DemoAthlete): AthleteAnalyticsDto {
    const today = this.today();
    const range = analyticsRange(today);
    const scopes = a.link?.scopes ?? [];
    return athleteAnalytics({
      athleteId: a.id,
      displayName: a.name,
      scopes,
      calendar: this.calendarFor(a, range.from, range.to, this.viewerOf(a)),
      today,
      wellness: scopes.includes("sleep_recovery")
        ? wellnessSeries({
            from: addDays(today, -13),
            to: today,
            records: a.wellness,
            priority: a.settings.sourcePriority,
            activities: a.activities,
            sleepNeedMinutes: a.settings.sleepNeedMinutes,
          })
        : null,
    });
  }

  /** Same builder as the server (ADR-0013). */
  private briefingFor(a: DemoAthlete, date: LocalDate, viewer?: Viewer): BriefingDto {
    return buildBriefing({
      athleteId: a.id,
      calendarDate: date,
      records: a.wellness.filter((w) => w.calendarDate <= date),
      priority: a.settings.sourcePriority,
      activities: a.activities.filter((x) => x.calendarDate < date),
      entries: a.entries.filter((e) => e.calendarDate === date),
      sleepNeedMinutes: a.settings.sleepNeedMinutes,
      ...(viewer ? { viewer } : {}),
    });
  }
  /** Demo: the rule-based parser only (no AI in the demo). */
  structureWorkout = async (text: string) => this.delay({ structure: parseWorkout(text) });
  coachAnalytics = async (): Promise<AnalyticsSummaryDto[]> => {
    this.me_();
    const rows = [...this.athletes.values()]
      .filter((a) => a.link?.status === "active")
      .map((a) => this.analyticsFor(a).summary);
    return this.delay(sortByAttention(rows));
  };
  athleteAnalytics = async (athleteId: string) =>
    this.delay(this.analyticsFor(this.athlete(athleteId)));
  coachInsights = async (): Promise<TeamInsightsDto> => {
    this.me_();
    const athletes = [...this.athletes.values()]
      .filter((a) => a.link?.status === "active")
      .map((a) => {
        const goal = this.goalOf(a);
        return { analytics: this.analyticsFor(a), goal: goal ? goalView(goal) : null };
      });
    return this.delay(teamInsights({ today: this.today(), athletes }));
  };
  adminOverview = async (): Promise<AdminOverviewDto> => {
    if (this.persona !== "admin") throw new ApiError(403, "Requires role: admin");
    // Same rule as the server: a passkey check in the last 12 hours.
    const verified = this.sec().verifiedAt;
    if (!verified || this.now().getTime() - Date.parse(verified) > 12 * 3600_000)
      throw new ApiError(403, "Confirm with your passkey", "step_up_required");
    return this.delay(demoAdminOverview(this.today(), this.now()));
  };
  coachAthletes = async (): Promise<CoachAthleteDto[]> => {
    this.me_();
    const today = this.today();
    const range = coachRowRange(today);
    const rows = [...this.athletes.values()]
      .flatMap((a) => (a.link ? [{ a, link: a.link }] : []))
      .map(({ a, link }) =>
        coachRowView({
          linkId: link.id,
          athleteId: a.id,
          displayName: a.name,
          status: link.status,
          scopes: link.scopes,
          primarySource: "garmin",
          today,
          ...(link.status === "active"
            ? {
                calendar: this.calendarFor(a, range.from, range.to, coachViewer(link.scopes)),
                lastComment: a.comments[0] ?? null,
                briefing: link.scopes.includes("sleep_recovery")
                  ? (() => {
                      const b = this.briefingFor(a, today, coachViewer(link.scopes));
                      return {
                        score: b.readiness.score,
                        needsAttention: b.advice.needsAttention,
                        calendarDate: today,
                      };
                    })()
                  : null,
              }
            : {}),
        }),
      )
      .sort(
        (x, y) => y.signals.length - x.signals.length || x.displayName.localeCompare(y.displayName),
      );
    return this.delay(rows);
  };
  inviteAthlete = async (email: string) => {
    const name = email.split("@")[0] ?? email;
    const id = this.id("demo-invited");
    this.athletes.set(id, {
      id,
      name,
      email,
      settings: { ...DEFAULT_ATHLETE_SETTINGS },
      entries: [],
      activities: [],
      feedback: new Map(),
      wellness: [],
      link: { id: `link-${id}`, status: "invited", scopes: [] },
      comments: [],
    });
  };
  athleteCalendar = async (athleteId: string, from: LocalDate, to: LocalDate) => {
    const a = this.athlete(athleteId);
    return this.delay(this.calendarFor(a, from, to, this.viewerOf(a)));
  };
  athleteActivity = async (athleteId: string, id: string) => {
    const a = this.athlete(athleteId);
    const viewer = this.viewerOf(a);
    if (!viewer.activities) throw new ApiError(403, "The athlete has not shared activities");
    return this.delay(this.detailFor(a, id, viewer));
  };
  private goalOf(a: DemoAthlete): GoalRowDemo | null {
    if (a.goal === undefined) {
      const seed = DEMO_GOALS[a.id];
      a.goal = seed
        ? {
            text: seed.text,
            raceDate: addDays(this.today(), seed.weeks * 7),
            setBy: seed.byCoach ? { id: COACH.id, name: COACH.name } : { id: a.id, name: a.name },
            updatedAt: this.now().toISOString(),
          }
        : null;
    }
    return a.goal;
  }
  private setGoal(a: DemoAthlete, input: GoalInput, by: { id: string; name: string }): GoalDto {
    a.goal = {
      text: input.text.trim(),
      raceDate: input.raceDate,
      setBy: by,
      updatedAt: this.now().toISOString(),
    };
    return goalView(a.goal);
  }
  goal = async (): Promise<GoalDto | null> => {
    const g = this.goalOf(this.me_());
    return this.delay(g ? goalView(g) : null);
  };
  saveGoal = async (input: GoalInput) => {
    const a = this.me_();
    return this.delay(this.setGoal(a, input, { id: a.id, name: a.name }));
  };
  removeGoal = async () => {
    this.me_().goal = null;
    return this.delay(undefined);
  };
  athleteGoal = async (athleteId: string): Promise<GoalDto | null> => {
    const g = this.goalOf(this.athlete(athleteId));
    return this.delay(g ? goalView(g) : null);
  };
  athleteHrZones = async (athleteId: string): Promise<HrZonesDto> => {
    const a = this.athlete(athleteId);
    return this.delay(
      hrZonesView(this.zoneProfilesOf(a), this.today(), a.settings, this.vendorProfilesOf(a)),
    );
  };
  saveAthleteGoal = async (athleteId: string, input: GoalInput) =>
    this.delay(this.setGoal(this.athlete(athleteId), input, { id: COACH.id, name: COACH.name }));
  athleteBriefing = async (athleteId: string) => {
    const a = this.athlete(athleteId);
    if (!a.link?.scopes.includes("sleep_recovery"))
      return Promise.reject(new ApiError(403, "The athlete has not shared sleep and recovery"));
    return this.delay(this.briefingFor(a, this.today(), this.viewerOf(a)));
  };
  athleteProgress = async (athleteId: string, weeks: number) => {
    const a = this.athlete(athleteId);
    if (!this.viewerOf(a).activities)
      return Promise.reject(new ApiError(403, "The athlete has not shared activities"));
    return this.delay(progressView(a.activities, this.today(), weeks));
  };
  createAthletePlan = async (athleteId: string, input: PlanInput) =>
    this.delay(this.addPlan(this.athlete(athleteId), input));
  updateAthletePlan = async (athleteId: string, id: string, patch: PlanPatch) =>
    this.delay(this.patchPlan(this.athlete(athleteId), id, patch));
  deleteAthletePlan = async (athleteId: string, id: string) =>
    this.removePlan(this.athlete(athleteId), id);
  athleteComments = async (athleteId: string) => this.delay(this.athlete(athleteId).comments);
  postAthleteComment = async (athleteId: string, input: CommentInput) =>
    this.delay(this.addComment(this.athlete(athleteId), COACH.id, input));
  endAthlete = async (athleteId: string) => {
    const a = this.athletes.get(athleteId);
    if (!a?.link) throw new ApiError(404, "Athlete not found");
    a.link = null;
  };

  /** Test helper: the date the demo considers "today". */
  get todayDate(): LocalDate {
    return this.today();
  }

  /** Days relative to today, for tests and seeded content. */
  relative(days: number): LocalDate {
    return addDays(this.today(), days);
  }
}

/** Offset (seconds) of a time zone from UTC at a local date and time (DST-aware). */
function zoneOffset(timeZone: string, date: string, time: string): number {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
  return Math.round((asUtc - guess) / 1000);
}
