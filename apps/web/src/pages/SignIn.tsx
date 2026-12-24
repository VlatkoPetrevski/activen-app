import type { SecondStepDto, SignInResponse } from "@activen/contracts";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../api/api.js";
import { useApi } from "../api/ApiContext.js";
import { AuthLayout } from "../auth/AuthLayout.js";
import { useAuth } from "../auth/AuthContext.js";
import { PasswordField, PasswordRules, passwordOk } from "../auth/PasswordField.js";
import { SecondStep } from "../auth/SecondStep.js";
import { renderGoogleButton, signInWithApple } from "../auth/social.js";
import {
  isCancelled,
  isSecondStep,
  passkeysSupported,
  signInWithPasskey,
} from "../lib/passkeys.js";
import { useI18n } from "../i18n/I18nContext.js";
import type { T } from "../i18n/I18nContext.js";
import { Icon } from "../ui/Icon.js";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
/**
 * Sign in with Apple needs a paid Apple Developer membership. Until it is set up
 * (VITE_APPLE_CLIENT_ID and the server's APPLE_CLIENT_IDS), the button stays hidden; the flow
 * itself is built and tested.
 */
const APPLE_CLIENT_ID = import.meta.env.VITE_APPLE_CLIENT_ID as string | undefined;

export function signInError(t: T, e: unknown): string {
  if (e instanceof ApiError && e.code === "account_exists")
    return t("auth.accountExists", {
      providers: (e.providers ?? [])
        .map((p) => t(`auth.provider.${p}` as "auth.provider.email"))
        .join(", "),
    });
  if (e instanceof ApiError && e.code === "invalid_credentials") return t("auth.password.invalid");
  if (e instanceof ApiError && e.status === 404) return t("auth.providerUnavailable");
  if (isCancelled(e)) return t("security.cancelled");
  if (e instanceof ApiError && e.status === 401) return t("auth.email.invalid");
  return t("common.error");
}

type Tab = "signIn" | "register";

/**
 * Sign in or create an account (design approved 29.11.2026): Google, then email and password.
 * "Are you a coach?" switches to coach mode (`?coach`): same accounts, a coach sign-up starts as a
 * coach and lands on the coach panel.
 */
export function SignInPage() {
  const api = useApi();
  const { status, reload } = useAuth();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const coach = params.has("coach");
  const home = coach ? "/coach" : "/";
  const from = (location.state as { from?: string } | null)?.from ?? home;
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api.providers() });
  const demo = api.mode === "demo";

  const [tab, setTab] = useState<Tab>("signIn");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<SecondStepDto | null>(null);
  const googleRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const finish = async (res: SignInResponse | undefined, to = from) => {
    await reload();
    navigate(res?.created ? "/welcome" : to, { replace: true });
  };

  const attempt = async (
    fn: () => Promise<SignInResponse | SecondStepDto | undefined>,
    to?: string,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (res && isSecondStep(res)) {
        setStep(res);
        setBusy(false);
        return;
      }
      // Stay "busy" on success: the page is leaving, and clearing it would redirect to `from`.
      await finish(res, to);
    } catch (e) {
      setError(signInError(t, e));
      setBusy(false);
    }
  };

  const googleOn = Boolean(GOOGLE_CLIENT_ID && providers.data?.google);
  useEffect(() => {
    if (!googleOn || !googleRef.current || !GOOGLE_CLIENT_ID) return;
    void renderGoogleButton(
      googleRef.current,
      GOOGLE_CLIENT_ID,
      locale,
      (idToken, nonce) => void attempt(() => api.signInWithIdToken("google", idToken, nonce)),
    ).catch(() => setError(t("common.error")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleOn, locale, tab]);

  if (status === "signedIn" && !busy) return <Navigate to={from} replace />;

  const signInDemo = api.signInDemo?.bind(api);
  const demoSignIn = () =>
    void attempt(async () => void (await signInDemo?.(coach ? "coach" : "athlete")), home);
  const appleOn = Boolean(APPLE_CLIENT_ID && providers.data?.apple);
  const passwordOn = providers.data?.password ?? false;
  const passkeyOn = !demo && passkeysSupported(api);

  const switchTab = (next: Tab) => {
    setTab(next);
    setError(null);
    setSent(null);
  };

  const submitSignIn = (e: FormEvent) => {
    e.preventDefault();
    if (demo) return demoSignIn();
    void attempt(() => api.signInWithPassword(email.trim(), password));
  };

  const submitRegister = async (e: FormEvent) => {
    e.preventDefault();
    // The rules under the field already say what to change; move there.
    if (!passwordOk(password, email)) {
      document.getElementById(`${id}-new-password`)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.registerWithPassword({
        email: email.trim(),
        password,
        ...(name.trim() ? { displayName: name.trim() } : {}),
        coach,
        locale,
      });
      setSent(email.trim());
      setPassword("");
    } catch (err) {
      setError(signInError(t, err));
    } finally {
      setBusy(false);
    }
  };

  if (step)
    return (
      <AuthLayout coach={coach} showCoachEntry={false}>
        <SecondStep
          step={step}
          onDone={(res) => finish(res)}
          onRestart={() => {
            setStep(null);
            setPassword("");
          }}
        />
      </AuthLayout>
    );

  // The demo entry is not part of the sign-in form: its own strip above it.
  const demoStrip = demo && signInDemo && (
    <section className="demo-strip" aria-labelledby={`${id}-demo`}>
      <p id={`${id}-demo`} className="demo-strip-text">
        <span className="badge">{t("auth.demo.badge")}</span> {t("auth.demo.intro")}
      </p>
      <div className="demo-strip-actions">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => void attempt(async () => void (await signInDemo("athlete")))}
        >
          <Icon name="run" size={16} /> {t("auth.demo.athlete")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => void attempt(async () => void (await signInDemo("coach")), "/coach")}
        >
          <Icon name="clipboard" size={16} /> {t("auth.demo.coach")}
        </button>
        {/* Demo only: every screen in a list, to open and test one by one. */}
        <a className="btn btn-ghost" href="./screens.html">
          {t("auth.demo.screens")}
        </a>
      </div>
    </section>
  );

  return (
    <AuthLayout coach={coach} before={demoStrip}>
      <div className="stack" style={{ gap: 4 }}>
        <h1>{coach ? t("auth.coach.title") : t("auth.welcome")}</h1>
        <p className="muted">{coach ? t("auth.coach.subtitle") : t("auth.tagline")}</p>
      </div>

      <div className="segmented auth-tabs" role="tablist" aria-label={t("auth.tabs")}>
        {(["signIn", "register"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`${id}-tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`${id}-panel`}
            onClick={() => switchTab(k)}
          >
            {t(`auth.tab.${k}`)}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${tab}`}
        className="stack-l"
      >
        {(googleOn || demo) && (
          <div className="stack">
            {googleOn ? (
              <div ref={googleRef} className="google-slot" />
            ) : (
              // Demo: Google is not configured; the same-looking button opens the sample data.
              <button
                type="button"
                className="btn btn-block btn-google"
                disabled={busy}
                onClick={demoSignIn}
              >
                <GoogleMark /> {t("auth.google")}
              </button>
            )}
            {appleOn && APPLE_CLIENT_ID && (
              <button
                type="button"
                className="btn btn-block btn-apple"
                disabled={busy}
                onClick={() =>
                  void attempt(async () => {
                    const r = await signInWithApple(APPLE_CLIENT_ID);
                    return api.signInWithIdToken("apple", r.idToken, r.nonce, r.name);
                  })
                }
              >
                {t("auth.apple")}
              </button>
            )}
          </div>
        )}
        {(googleOn || appleOn || demo) && passwordOn && <div className="or">{t("auth.or")}</div>}

        {passwordOn &&
          (tab === "signIn" ? (
            <form className="stack" onSubmit={submitSignIn} noValidate={demo}>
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
              <PasswordField
                id={`${id}-password`}
                label={t("auth.password.label")}
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                aside={
                  <Link
                    to="/auth/forgot"
                    state={{ email }}
                    className="small"
                    aria-label={t("auth.password.forgotFull")}
                  >
                    {t("auth.password.forgot")}
                  </Link>
                }
              />
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {t("auth.password.submit")}
              </button>
            </form>
          ) : sent ? (
            <div className="alert info" role="status">
              {demo
                ? t("auth.register.demoSent", { email: sent })
                : t("auth.register.sent", { email: sent })}
            </div>
          ) : (
            <form className="stack" onSubmit={(e) => void submitRegister(e)}>
              <div className="field">
                <label htmlFor={`${id}-name`}>{t("auth.register.name")}</label>
                <input
                  id={`${id}-name`}
                  className="input"
                  autoComplete="name"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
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
              <PasswordField
                id={`${id}-new-password`}
                label={t("auth.password.label")}
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                describedBy={`${id}-rules`}
              />
              <PasswordRules id={`${id}-rules`} password={password} email={email} />
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {t("auth.register.submit")}
              </button>
            </form>
          ))}

        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        {providers.isError && <div className="alert error">{t("common.error")}</div>}

        {passkeyOn && tab === "signIn" && (
          <button
            type="button"
            className="btn btn-ghost btn-block"
            disabled={busy}
            onClick={() => void attempt(() => signInWithPasskey(api))}
          >
            <Icon name="lock" size={18} /> {t("security.signInWithPasskey")}
          </button>
        )}

        <p className="tiny muted">{t("auth.terms")}</p>
      </div>
    </AuthLayout>
  );
}

/** Google's "G" mark (brand guidelines: the four-colour G on white, unaltered). */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6C12.3 13.4 17.7 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.5 5.8c4.4-4 6.8-10 6.8-17.2z"
      />
      <path
        fill="#FBBC05"
        d="M10.4 28.8A14.5 14.5 0 0 1 9.5 24c0-1.7.3-3.3.9-4.8l-7.8-6A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-4-13.6-9.6l-7.8 6C6.6 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}
