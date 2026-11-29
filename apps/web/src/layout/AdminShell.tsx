import { Outlet } from "react-router";
import { useAuth } from "../auth/AuthContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { LanguageSwitch } from "../ui/LanguageSwitch.js";
import { Brand } from "./AthleteShell.js";
import { DemoBanner } from "./DemoBanner.js";

/** The platform app's frame (admin.activen.app): one dashboard, language, sign out. */
export function AdminShell() {
  const { t } = useI18n();
  const { signOut } = useAuth();
  return (
    <>
      <DemoBanner />
      <header className="coach-top">
        <Brand />
        <span className="chip teal">{t("admin.badge")}</span>
        <div className="row" style={{ marginLeft: "auto" }}>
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
