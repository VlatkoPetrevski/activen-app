import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/api.js";
import { useApi } from "../../api/ApiContext.js";
import { useMe } from "../../auth/AuthContext.js";
import { PasswordField, PasswordRules, passwordOk } from "../../auth/PasswordField.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { Section } from "./Section.js";

/**
 * Change the password (the current one is needed) or set a first one for an account that signs
 * in with Google or an email link. Every other device is signed out afterwards.
 */
export function PasswordSection() {
  const api = useApi();
  const me = useMe();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["me", "profile"], queryFn: () => api.profile() });
  const has = profile.data?.hasPassword ?? false;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [state, setState] = useState<
    "idle" | "saving" | "saved" | "wrong" | "mismatch" | "weak" | "reauth" | "error"
  >("idle");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordOk(next, me.user.email ?? "")) return setState("weak");
    if (next !== repeat) return setState("mismatch");
    setState("saving");
    try {
      await api.changePassword(has ? { current, password: next } : { password: next });
      setCurrent("");
      setNext("");
      setRepeat("");
      setState("saved");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const code = err instanceof ApiError ? err.code : undefined;
      setState(
        status === 401
          ? "wrong"
          : status === 422
            ? "weak"
            : code === "reauth_required" || code === "step_up_required"
              ? "reauth"
              : "error",
      );
    }
  };

  return (
    <Section
      title={t("password.title")}
      help="password"
      info={has ? t("password.has") : t("password.none")}
    >
      <form className="stack" onSubmit={(e) => void submit(e)}>
        {has && (
          <PasswordField
            id="pw-current"
            label={t("password.current")}
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
        )}
        <PasswordField
          id="pw-new"
          label={t("password.new")}
          value={next}
          onChange={(v) => {
            setNext(v);
            setState("idle");
          }}
          autoComplete="new-password"
          describedBy="pw-rules"
        />
        <PasswordRules id="pw-rules" password={next} email={me.user.email ?? ""} />
        <PasswordField
          id="pw-repeat"
          label={t("password.repeat")}
          value={repeat}
          onChange={(v) => {
            setRepeat(v);
            setState("idle");
          }}
          autoComplete="new-password"
        />
        {state !== "idle" && state !== "saving" && (
          <p
            className="small"
            role={state === "saved" ? "status" : "alert"}
            style={state === "saved" ? undefined : { color: "var(--bad)" }}
          >
            {t(`password.state.${state}`)}
          </p>
        )}
        <p className="tiny muted">{t("password.othersOut")}</p>
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={state === "saving"}>
            {has ? t("password.change") : t("password.set")}
          </button>
        </div>
      </form>
    </Section>
  );
}
