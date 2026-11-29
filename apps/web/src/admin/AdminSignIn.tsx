import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useApi } from "../api/ApiContext.js";
import { useAuth } from "../auth/AuthContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { confirmWithPasskey, passkeysSupported, signInWithPasskey } from "../lib/passkeys.js";
import { signInError } from "../pages/SignIn.js";
import { Icon } from "../ui/Icon.js";
import { LanguageSwitch } from "../ui/LanguageSwitch.js";

/**
 * Operators sign in with a passkey only: phishing-resistant, and it is the fresh check the
 * platform data asks for (step-up). The passkey is added in the ActiveN app first.
 */
export function AdminSignInPage() {
  const api = useApi();
  const { status, reload } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "signedIn" && !busy) return <Navigate to="/" replace />;

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      if (api.mode === "demo" && api.signInDemo) {
        // The demo has no server to check a signature: the operator persona, then its passkey.
        await api.signInDemo("admin");
        await confirmWithPasskey(api);
      } else await signInWithPasskey(api);
      await reload();
      navigate("/", { replace: true });
    } catch (e) {
      setError(signInError(t, e));
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="row-between">
          <span className="brand">
            <img src="./icon.svg" alt="" width={32} height={32} />
            ActiveN
            <span className="chip teal">{t("admin.badge")}</span>
          </span>
          <LanguageSwitch />
        </div>
        <div className="card stack-l" style={{ padding: 24 }}>
          <div className="stack" style={{ gap: 6 }}>
            <h1>{t("adminApp.title")}</h1>
            <p className="muted">{t("adminApp.subtitle")}</p>
          </div>
          {passkeysSupported(api) ? (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy}
              onClick={() => void signIn()}
            >
              <Icon name="key" size={18} /> {t("adminApp.signIn")}
            </button>
          ) : (
            <p className="small">{t("adminApp.unsupported")}</p>
          )}
          {error && (
            <p className="small" role="alert" style={{ color: "var(--bad)" }}>
              {error}
            </p>
          )}
          <p className="tiny muted">{t("adminApp.hint")}</p>
        </div>
      </div>
    </div>
  );
}
