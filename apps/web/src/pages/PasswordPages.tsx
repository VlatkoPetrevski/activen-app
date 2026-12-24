import type { SecondStepDto, SignInResponse } from "@activen/contracts";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ApiError } from "../api/api.js";
import { useApi } from "../api/ApiContext.js";
import { AuthLayout } from "../auth/AuthLayout.js";
import { useAuth } from "../auth/AuthContext.js";
import { PasswordField, PasswordRules, passwordOk } from "../auth/PasswordField.js";
import { SecondStep } from "../auth/SecondStep.js";
import { isSecondStep } from "../lib/passkeys.js";
import { useI18n } from "../i18n/I18nContext.js";
import { Loading } from "../ui/States.js";
import { signInError } from "./SignIn.js";

/** The token arrives in the URL fragment (never sent to servers); it is removed right away. */
function takeToken(): string | null {
  const match = /token=([\w-]+)/.exec(window.location.hash);
  if (match) window.history.replaceState(null, "", window.location.pathname);
  return match?.[1] ?? null;
}

function useFinish() {
  const { reload } = useAuth();
  const navigate = useNavigate();
  return async (res: SignInResponse) => {
    await reload();
    const coach = res.user.roles.includes("coach") && !res.user.roles.includes("athlete");
    navigate(res.created ? "/welcome" : coach ? "/coach" : "/", { replace: true });
  };
}

/** "Forgot password": always the same answer, whether or not the address has an account. */
export function ForgotPasswordPage() {
  const api = useApi();
  const { t, locale } = useI18n();
  const location = useLocation();
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? "");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email.trim(), locale);
      setSent(email.trim());
    } catch (err) {
      setError(signInError(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout coach={false} showCoachEntry={false}>
      <div className="stack" style={{ gap: 4 }}>
        <h1>{t("auth.forgot.title")}</h1>
        <p className="muted">{t("auth.forgot.intro")}</p>
      </div>
      {sent ? (
        <div className="alert info" role="status">
          {t("auth.forgot.sent", { email: sent })}
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <div className="field">
            <label htmlFor={`${id}-email`}>{t("auth.email.label")}</label>
            <input
              id={`${id}-email`}
              className="input"
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {t("auth.forgot.submit")}
          </button>
        </form>
      )}
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      <Link to="/sign-in" className="small">
        {t("auth.forgot.back")}
      </Link>
    </AuthLayout>
  );
}

/** The emailed link: choose a new password; every other device is signed out. */
export function ResetPasswordPage() {
  const api = useApi();
  const { t } = useI18n();
  const finish = useFinish();
  const [token] = useState(takeToken);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(token ? null : t("auth.reset.invalid"));
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<SecondStepDto | null>(null);
  const id = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!passwordOk(password, "")) {
      document.getElementById(`${id}-password`)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.resetPassword(token, password);
      if (isSecondStep(res)) setStep(res);
      else await finish(res);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? t("auth.reset.invalid")
          : err instanceof ApiError && err.status === 501
            ? t("auth.demo.unavailable")
            : signInError(t, err),
      );
      setBusy(false);
    }
  };

  if (step)
    return (
      <AuthLayout coach={false} showCoachEntry={false}>
        <SecondStep step={step} onDone={finish} onRestart={() => setStep(null)} />
      </AuthLayout>
    );

  return (
    <AuthLayout coach={false} showCoachEntry={false}>
      <div className="stack" style={{ gap: 4 }}>
        <h1>{t("auth.reset.title")}</h1>
        <p className="muted">{t("auth.reset.note")}</p>
      </div>
      {token && (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <PasswordField
            id={`${id}-password`}
            label={t("auth.password.new")}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            describedBy={`${id}-rules`}
          />
          <PasswordRules id={`${id}-rules`} password={password} email="" />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {t("auth.reset.submit")}
          </button>
        </form>
      )}
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {error && (
        <Link to="/auth/forgot" className="btn btn-secondary btn-block">
          {t("auth.forgot.submit")}
        </Link>
      )}
    </AuthLayout>
  );
}

/** The emailed sign-up link: opens the account and signs in. */
export function ConfirmRegistrationPage() {
  const api = useApi();
  const { t } = useI18n();
  const finish = useFinish();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<SecondStepDto | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = takeToken();
    if (!token) {
      setError(t("auth.email.invalid"));
      return;
    }
    api
      .confirmRegistration(token)
      .then(async (res) => {
        if (isSecondStep(res)) setStep(res);
        else await finish(res);
      })
      .catch((e: unknown) => setError(signInError(t, e)));
    // Runs once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, t]);

  return (
    <AuthLayout coach={false} showCoachEntry={false}>
      {step ? (
        <SecondStep step={step} onDone={finish} onRestart={() => navigate("/sign-in")} />
      ) : error ? (
        <>
          <h1>{t("auth.confirm.title")}</h1>
          <div className="alert error" role="alert">
            {error}
          </div>
          <Link className="btn btn-primary" to="/sign-in">
            {t("auth.title")}
          </Link>
        </>
      ) : (
        <>
          <h1>{t("auth.confirm.title")}</h1>
          <p>{t("auth.confirm.working")}</p>
          <Loading />
        </>
      )}
    </AuthLayout>
  );
}
