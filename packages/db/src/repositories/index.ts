import type { Db } from "../client.js";
import { AdminStatsRepository } from "./admin-stats.js";
import { SecurityRepository } from "./security.js";
import { ActivitiesRepository } from "./activities.js";
import { ActivityFilesRepository } from "./activity-files.js";
import { CoachingRepository } from "./coaching.js";
import { CommentsRepository } from "./comments.js";
import { ConnectionsRepository } from "./connections.js";
import { FeedbackRepository } from "./feedback.js";
import { HrZonesRepository } from "./hr-zones.js";
import { GoalsRepository } from "./goals.js";
import { NotificationsRepository } from "./notifications.js";
import { LoginTokensRepository, type LoginTokenPolicy } from "./login-tokens.js";
import { PasswordsRepository, type PasswordLockoutPolicy } from "./passwords.js";
import { BillingRepository } from "./billing.js";
import { BriefingAiRepository } from "./briefing-ai.js";
import { PlansRepository } from "./plans.js";
import { ProfilesRepository } from "./profiles.js";
import { SessionsRepository, type SessionPolicy } from "./sessions.js";
import { SettingsRepository } from "./settings.js";
import { SyncEventsRepository } from "./sync-events.js";
import { UsersRepository } from "./users.js";
import { WellnessRepository } from "./wellness.js";

export interface Repositories {
  users: UsersRepository;
  settings: SettingsRepository;
  profiles: ProfilesRepository;
  billing: BillingRepository;
  briefingAi: BriefingAiRepository;
  activities: ActivitiesRepository;
  activityFiles: ActivityFilesRepository;
  hrZones: HrZonesRepository;
  plans: PlansRepository;
  feedback: FeedbackRepository;
  syncEvents: SyncEventsRepository;
  coaching: CoachingRepository;
  sessions: SessionsRepository;
  loginTokens: LoginTokensRepository;
  comments: CommentsRepository;
  connections: ConnectionsRepository;
  wellness: WellnessRepository;
  notifications: NotificationsRepository;
  goals: GoalsRepository;
  adminStats: AdminStatsRepository;
  security: SecurityRepository;
  passwords: PasswordsRepository;
}

export interface RepositoryOptions {
  sessionPolicy?: SessionPolicy;
  loginTokenPolicy?: LoginTokenPolicy;
  passwordLockout?: PasswordLockoutPolicy;
}

export function createRepositories(db: Db, options: RepositoryOptions = {}): Repositories {
  return {
    users: new UsersRepository(db),
    settings: new SettingsRepository(db),
    profiles: new ProfilesRepository(db),
    billing: new BillingRepository(db),
    briefingAi: new BriefingAiRepository(db),
    activities: new ActivitiesRepository(db),
    activityFiles: new ActivityFilesRepository(db),
    hrZones: new HrZonesRepository(db),
    plans: new PlansRepository(db),
    feedback: new FeedbackRepository(db),
    syncEvents: new SyncEventsRepository(db),
    coaching: new CoachingRepository(db),
    sessions: new SessionsRepository(db, options.sessionPolicy),
    loginTokens: new LoginTokensRepository(db, options.loginTokenPolicy),
    comments: new CommentsRepository(db),
    connections: new ConnectionsRepository(db),
    wellness: new WellnessRepository(db),
    notifications: new NotificationsRepository(db),
    goals: new GoalsRepository(db),
    adminStats: new AdminStatsRepository(db),
    passwords: new PasswordsRepository(db, options.passwordLockout),
    security: new SecurityRepository(db),
  };
}
