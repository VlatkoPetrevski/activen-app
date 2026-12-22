import { APPEARANCES, type Appearance } from "@activen/domain";
import { useI18n } from "../../i18n/I18nContext.js";
import { applyAppearance } from "../../lib/theme.js";
import { FormatFields } from "../../settings/FormatFields.js";
import type { SettingsEditor } from "../../settings/useSettingsEditor.js";
import { Section } from "./Section.js";

const TIME_ZONES = (() => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["Europe/Skopje"];
  }
})();

/** A tiny picture of the app in a theme: page, card, accent and a line of text. */
function Swatch({ theme }: { theme: Appearance }) {
  if (theme === "auto")
    return (
      <span className="theme-swatch split" aria-hidden>
        <span className="half" data-preview="light">
          <i />
          <b />
        </span>
        <span className="half" data-preview="dark">
          <i />
          <b />
        </span>
      </span>
    );
  return (
    <span className="theme-swatch" data-preview={theme} aria-hidden>
      <i />
      <b />
      <em />
    </span>
  );
}

/** Profile › Appearance and language: color scheme, language, units and time zone. */
export function AppearanceSection({ editor }: { editor: SettingsEditor }) {
  const { t, locale } = useI18n();
  const { settings, save, saving } = editor;
  const choose = (a: Appearance) => {
    applyAppearance(a); // at once; saved for the other devices in the background
    void save({ appearance: a });
  };
  return (
    <Section
      title={t("appearance.title")}
      help="appearance"
      info={`${t(`appearance.${settings.appearance}`)} · ${locale.toUpperCase()} · ${t(`profile.units.${settings.unitSystem}`)}`}
    >
      <fieldset className="theme-grid">
        <legend className="sub-label">{t("appearance.theme")}</legend>
        {APPEARANCES.map((a) => (
          <label key={a} className={`theme-card${settings.appearance === a ? " on" : ""}`}>
            <input
              type="radio"
              name="appearance"
              className="sr-only"
              value={a}
              checked={settings.appearance === a}
              onChange={() => choose(a)}
            />
            <Swatch theme={a} />
            <span className="theme-name">{t(`appearance.${a}`)}</span>
            <span className="tiny muted">{t(`appearance.${a}.hint`)}</span>
          </label>
        ))}
      </fieldset>
      <div className="form-grid">
        <FormatFields editor={editor} hint />
        <div className="field full">
          <label htmlFor="tz">{t("profile.timeZone")}</label>
          <select
            id="tz"
            className="input"
            value={settings.timeZone}
            disabled={saving}
            onChange={(e) => void save({ timeZone: e.target.value })}
          >
            {TIME_ZONES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Section>
  );
}
