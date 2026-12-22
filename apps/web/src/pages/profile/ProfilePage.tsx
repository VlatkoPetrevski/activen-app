import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useApi } from "../../api/ApiContext.js";
import { useAuth, useMe } from "../../auth/AuthContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { QueryView } from "../../ui/States.js";
import { SettingsError } from "../../settings/SettingsError.js";
import { useSettingsEditor } from "../../settings/useSettingsEditor.js";
import { AppearanceSection } from "./AppearanceSection.js";
import { HrZonesSection } from "./HrZonesSection.js";
import { IntegrationsSection } from "./IntegrationsSection.js";
import { PasswordSection } from "./PasswordSection.js";
import { PersonalSection } from "./PersonalSection.js";
import { ProfileHeader } from "./ProfileHeader.js";
import { NotificationsSection, PlanningSection } from "./TrainingAppSections.js";
import { Section } from "./Section.js";
import { SecuritySection } from "./SecuritySection.js";

/** A labelled group of profile sections (Personal, Training, App, Account). */
function ProfileGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="profile-group" aria-labelledby={`pg-${id}`}>
      <h2 id={`pg-${id}`} className="group-label">
        {title}
      </h2>
      <div className="stack">{children}</div>
    </section>
  );
}

/**
 * My profile: photo and name on top, then the sections in four groups — personal data;
 * training (integrations with the main source, heart-rate zones, planning); the app (appearance
 * and language, notifications); the account (sign-in, password, security, devices, roles).
 */
export function ProfilePage() {
  const api = useApi();
  const me = useMe();
  const { reload, signOut } = useAuth();
  const { t, f } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const editor = useSettingsEditor();
  const sessions = useQuery({ queryKey: ["me", "sessions"], queryFn: () => api.sessions() });
  const isCoach = me.user.roles.includes("coach");

  /** Runs an account action; failures show one localized message instead of a stray rejection. */
  const run = async (fn: () => Promise<unknown>, after: () => Promise<unknown> = reload) => {
    setError(null);
    try {
      await fn();
      await after();
    } catch {
      setError(t("common.error"));
    }
  };
  const refreshSessions = () => queryClient.invalidateQueries({ queryKey: ["me", "sessions"] });

  return (
    <div className="stack-l profile-page">
      <ProfileHeader />

      <ProfileGroup id="personal" title={t("profileGroup.personal")}>
        <PersonalSection />
      </ProfileGroup>

      <ProfileGroup id="training" title={t("profileGroup.training")}>
        <IntegrationsSection editor={editor} />
        <HrZonesSection editor={editor} />
        <PlanningSection editor={editor} />
      </ProfileGroup>

      <ProfileGroup id="app" title={t("profileGroup.app")}>
        <AppearanceSection editor={editor} />
        <NotificationsSection editor={editor} />
        <SettingsError show={editor.error} />
      </ProfileGroup>

      <ProfileGroup id="account" title={t("profileGroup.account")}>
        <Section title={t("profile.roles")} help="roles">
          <label className="check">
            <input
              type="checkbox"
              checked={isCoach}
              onChange={(e) =>
                void run(() => (e.target.checked ? api.addRole("coach") : api.removeRole("coach")))
              }
            />
            {t("profile.becomeCoach")}
          </label>
        </Section>

        <Section title={t("profile.signIn")} help="signIn">
          <div className="list">
            {me.identities.map((i) => (
              <div key={i.id} className="list-item">
                <span className="grow">
                  {t(`auth.provider.${i.provider}`)} <span className="muted small">{i.email}</span>
                </span>
                {me.identities.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => void run(() => api.unlinkIdentity(i.id))}
                  >
                    {t("profile.unlink")}
                  </button>
                )}
              </div>
            ))}
          </div>
        </Section>

        <PasswordSection />
        <SecuritySection />

        <Section title={t("profile.devices")} help="devices">
          <QueryView query={sessions}>
            {(list) => (
              <div className="list">
                {list.map((s) => (
                  <div key={s.id} className="list-item">
                    <span className="grow small">
                      {s.current ? (
                        <strong>{t("profile.thisDevice")}</strong>
                      ) : (
                        (s.userAgent ?? "—").slice(0, 60)
                      )}
                      <span className="muted">
                        {" "}
                        ·{" "}
                        {t("profile.lastUsed", {
                          date: f.date(s.lastUsedAt.slice(0, 10), "dayMonth"),
                        })}
                      </span>
                    </span>
                    {!s.current && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => void run(() => api.revokeSession(s.id), refreshSessions)}
                      >
                        {t("auth.signOut")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </QueryView>
          {(sessions.data?.length ?? 0) > 1 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void run(() => api.revokeOtherSessions(), refreshSessions)}
            >
              {t("profile.signOutOthers")}
            </button>
          )}
        </Section>
      </ProfileGroup>

      <section className="card stack" style={{ borderColor: "var(--bad)" }}>
        <h2>{t("profile.delete")}</h2>
        <p className="small muted">{t("profile.deleteHint")}</p>
        <div className="row">
          <label className="sr-only" htmlFor="confirm-delete">
            DELETE
          </label>
          <input
            id="confirm-delete"
            className="input grow"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="DELETE"
          />
          <button
            type="button"
            className="btn btn-danger"
            disabled={confirm !== "DELETE"}
            onClick={() =>
              void run(
                () => api.deleteAccount(),
                async () => {
                  await signOut();
                  navigate("/sign-in", { replace: true });
                },
              )
            }
          >
            {t("common.delete")}
          </button>
        </div>
      </section>
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      <p className="tiny muted">{t("disclaimer.nutrition")}</p>
    </div>
  );
}
