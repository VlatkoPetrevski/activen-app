import { PASSWORD_MIN, passwordProblems, type PasswordProblem } from "@activen/domain";
import { useState, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { Icon } from "../ui/Icon.js";

/**
 * A password input with a show/hide toggle. `autoComplete` tells password managers what it is:
 * `current-password` to sign in, `new-password` to choose one (they then offer a strong one).
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  describedBy,
  aside,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  describedBy?: string;
  /** Shown at the end of the label row (e.g. "Forgot?"). */
  aside?: ReactNode;
}) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <div className="label-row">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div className="password-input">
        <input
          id={id}
          className="input"
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={256}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={shown ? t("auth.password.hide") : t("auth.password.show")}
          aria-pressed={shown}
          onClick={() => setShown((s) => !s)}
        >
          <Icon name={shown ? "eyeOff" : "eye"} size={18} />
        </button>
      </div>
    </div>
  );
}

const ORDER: PasswordProblem[] = ["tooShort", "tooLong", "common", "containsEmail", "repetitive"];

/**
 * The rules while a new password is typed: what still needs changing, or that it is fine. A polite
 * live region, so a screen reader hears the change without losing its place.
 */
export function PasswordRules({
  id,
  password,
  email,
}: {
  id: string;
  password: string;
  email: string;
}) {
  const { t } = useI18n();
  const problems = password ? passwordProblems(password, email) : [];
  const left = PASSWORD_MIN - [...password.normalize("NFKC")].length;
  return (
    <div id={id} className="password-rules small" aria-live="polite">
      {!password ? (
        <span className="muted">{t("auth.password.rules")}</span>
      ) : problems.length === 0 ? (
        <span className="ok">
          <Icon name="check" size={16} /> {t("auth.password.ok")}
        </span>
      ) : (
        <ul>
          {ORDER.filter((p) => problems.includes(p)).map((p) => (
            <li key={p}>
              {p === "tooShort"
                ? t("auth.password.problem.tooShort", { n: left })
                : t(`auth.password.problem.${p}`)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const passwordOk = (password: string, email: string) =>
  passwordProblems(password, email).length === 0;
