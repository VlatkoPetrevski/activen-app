import type { ReactNode } from "react";
import { Link } from "react-router";
import { useI18n } from "../i18n/I18nContext.js";
import { Icon } from "../ui/Icon.js";
import { LanguageSwitch } from "../ui/LanguageSwitch.js";

/** Where the coach entry leads, and back. Coach mode is `?coach` on the sign-in page. */
export const COACH_SIGN_IN = "/sign-in?coach";

/**
 * The frame of the sign-in pages: brand and language at the top; on a wide screen a short panel
 * about the app beside the form and "Are you a coach?" in the top right, on a phone that entry
 * sits under the form (`CoachEntry`).
 */
export function AuthLayout({
  coach,
  showCoachEntry = true,
  before,
  children,
}: {
  coach: boolean;
  showCoachEntry?: boolean;
  /** Shown above the form, outside it (the demo entry). */
  before?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="auth-page">
      <header className="auth-top">
        <Link to="/sign-in" className="brand" aria-label="ActiveN">
          <img src="./icon.svg" alt="" width={28} height={28} />
          <span aria-hidden="true">
            Active<span className="brand-n">N</span>
          </span>
        </Link>
        <div className="auth-top-end">
          <LanguageSwitch />
          {showCoachEntry && (
            <Link className="coach-pill wide-only" to={coach ? "/sign-in" : COACH_SIGN_IN} replace>
              <Icon name={coach ? "run" : "clipboard"} size={16} />
              {coach ? t("auth.coach.back") : t("auth.coach.question")}
            </Link>
          )}
        </div>
      </header>
      <main className="auth-main">
        {before}
        <div className={`auth-frame${coach ? " is-coach" : ""}`}>
          <aside className="auth-side wide-only" aria-label="ActiveN">
            <p className="auth-side-title">{t("auth.side.title")}</p>
            <ul>
              <li>
                <Icon name="watch" size={18} /> {t("auth.side.vendors")}
              </li>
              <li>
                <Icon name="sun" size={18} /> {t("auth.side.briefing")}
              </li>
              <li>
                <Icon name="athletes" size={18} /> {t("auth.side.coach")}
              </li>
            </ul>
          </aside>
          <div className="auth-form">{children}</div>
        </div>
        {showCoachEntry && <CoachEntry coach={coach} />}
      </main>
    </div>
  );
}

/** On a phone: a separate, clearly marked entry under the form. */
function CoachEntry({ coach }: { coach: boolean }) {
  const { t } = useI18n();
  return (
    <Link className="coach-entry narrow-only" to={coach ? "/sign-in" : COACH_SIGN_IN} replace>
      <Icon name={coach ? "run" : "clipboard"} size={20} />
      <span className="coach-entry-text">
        <strong>{coach ? t("auth.coach.back") : t("auth.coach.question")}</strong>
        <span>{coach ? t("auth.coach.backEnter") : t("auth.coach.enter")}</span>
      </span>
      <Icon name="arrowRight" size={18} />
    </Link>
  );
}
