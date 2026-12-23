import { useMe } from "../../auth/AuthContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import type { SettingsEditor } from "../../settings/useSettingsEditor.js";
import { Section } from "./Section.js";

/** Profile › Planning: automatic workout-step suggestions while a plan text is written. */
export function PlanningSection({ editor }: { editor: SettingsEditor }) {
  const { t } = useI18n();
  const { settings, save, saving } = editor;
  return (
    <Section
      title={t("profile.planning")}
      help="planning"
      info={t(settings.workoutSuggestions ? "profile.suggestions.on" : "profile.suggestions.off")}
    >
      <label className="check">
        <input
          type="checkbox"
          checked={settings.workoutSuggestions}
          disabled={saving}
          onChange={(e) => void save({ workoutSuggestions: e.target.checked })}
        />
        {t("profile.suggestions")}
      </label>
      <p className="small muted">{t("profile.suggestionsHint")}</p>
    </Section>
  );
}

/** Profile › Notifications: the morning briefing email and the nightly sleep need. */
export function NotificationsSection({ editor }: { editor: SettingsEditor }) {
  const { t } = useI18n();
  const me = useMe();
  const { settings, save, saving } = editor;
  return (
    <Section
      title={t("profile.notifications")}
      help="notifications"
      info={
        settings.briefingReminder.enabled
          ? t("profile.briefing.on", { time: settings.briefingReminder.time })
          : t("profile.briefing.off")
      }
    >
      {/* One setting per row: the choice on the left, its control on the right, the hint below. */}
      <div className="setting-group">
        <label className="check">
          <input
            type="checkbox"
            checked={settings.briefingReminder.enabled}
            disabled={saving}
            onChange={(e) =>
              void save({
                briefingReminder: { ...settings.briefingReminder, enabled: e.target.checked },
              })
            }
          />
          {t("profile.briefingEmail")}
        </label>
        <div className="setting-row">
          <label htmlFor="briefing-time">{t("profile.briefingTime")}</label>
          <input
            id="briefing-time"
            className="input num setting-control"
            type="time"
            step={300}
            defaultValue={settings.briefingReminder.time}
            disabled={saving}
            onBlur={(e) => {
              const time = e.target.value.slice(0, 5);
              if (/^([01]\d|2[0-3]):[0-5]\d$/.test(time) && time !== settings.briefingReminder.time)
                void save({ briefingReminder: { ...settings.briefingReminder, time } });
            }}
          />
        </div>
        <p className="small muted">{t("profile.briefingHint")}</p>
      </div>
      <div className="setting-group">
        <label className="check">
          <input
            type="checkbox"
            checked={settings.aiBriefing}
            disabled={saving || (!me.entitlements.aiBriefing && !settings.aiBriefing)}
            aria-describedby="ai-consent"
            onChange={(e) => void save({ aiBriefing: e.target.checked })}
          />
          {t("ai.setting")}
          {!me.entitlements.aiBriefing && <span className="chip tiny">{t("ai.planOnly")}</span>}
        </label>
        <p id="ai-consent" className="small muted">
          {t("ai.consent")}
        </p>
      </div>
      <div className="setting-group">
        <div className="setting-row">
          <label htmlFor="sleep-need">{t("profile.sleepNeed")}</label>
          <input
            id="sleep-need"
            className="input num setting-control narrow"
            type="number"
            min={5}
            max={12}
            step={0.25}
            defaultValue={settings.sleepNeedMinutes / 60}
            onBlur={(e) => {
              const minutes = Math.round(Number(e.target.value) * 60);
              if (minutes >= 300 && minutes <= 720 && minutes !== settings.sleepNeedMinutes)
                void save({ sleepNeedMinutes: minutes });
            }}
          />
        </div>
        <p className="small muted">{t("profile.sleepNeedHint")}</p>
      </div>
    </Section>
  );
}
