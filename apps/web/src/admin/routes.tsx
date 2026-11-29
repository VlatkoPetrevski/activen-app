import type { ReactNode } from "react";
import type { RouteObject } from "react-router";
import { useAuth } from "../auth/AuthContext.js";
import { RequireAuth } from "../app/RequireAuth.js";
import { useI18n } from "../i18n/I18nContext.js";
import { AdminShell } from "../layout/AdminShell.js";
import { AdminDashboard } from "../pages/admin/AdminDashboard.js";
import { NotFound } from "../pages/NotFound.js";
import { AdminSignInPage } from "./AdminSignIn.js";

/** Signed in, but not an operator: nothing of the platform is shown. */
function RequireAdmin({ children }: { children: ReactNode }) {
  const { me, signOut } = useAuth();
  const { t } = useI18n();
  if (me?.user.roles.includes("admin")) return <>{children}</>;
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="card stack" style={{ padding: 24 }}>
          <h1>{t("adminApp.noAccess")}</h1>
          <p className="muted">{t("adminApp.noAccessHint")}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void signOut()}>
            {t("auth.signOut")}
          </button>
        </div>
      </div>
    </div>
  );
}

export const adminRoutes: RouteObject[] = [
  { path: "/sign-in", element: <AdminSignInPage /> },
  {
    element: (
      <RequireAuth>
        <RequireAdmin>
          <AdminShell />
        </RequireAdmin>
      </RequireAuth>
    ),
    children: [{ index: true, element: <AdminDashboard /> }],
  },
  { path: "*", element: <NotFound /> },
];
