import { NavLink, Outlet } from "react-router";
import { useAuth, useMe } from "../auth/AuthContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { Icon } from "../ui/Icon.js";
import { LanguageSwitch } from "../ui/LanguageSwitch.js";
import { Brand } from "./AthleteShell.js";
import { DemoBanner } from "./DemoBanner.js";

/** The operators' area: one dashboard, the way back to the person's other views. */
export function AdminShell() {
  const { t } = useI18n();
  const me = useMe();
  const { signOut } = useAuth();
  const roles = me.user.roles;
  return (
    <>
      <DemoBanner />
      <header className="coach-top">
        <Brand />
        <span className="chip teal">{t("admin.badge")}</span>
        <div className="row" style={{ marginLeft: "auto" }}>
          {roles.includes("coach") && (
            <NavLink to="/coach" className="btn btn-secondary btn-small">
              <Icon name="swap" size={16} /> <span>{t("nav.coachView")}</span>
            </NavLink>
          )}
          {roles.includes("athlete") && (
            <NavLink to="/" className="btn btn-secondary btn-small">
              <Icon name="swap" size={16} /> <span>{t("nav.athleteView")}</span>
            </NavLink>
          )}
          <LanguageSwitch />
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void signOut()}>
            {t("auth.signOut")}
          </button>
        </div>
      </header>
      <main className="main wide">
        <Outlet />
      </main>
    </>
  );
}
