import type { SecondStepDto, SignInResponse } from "@activen/contracts";
import { useState } from "react";
import { ApiError } from "../api/api.js";
import { useApi } from "../api/ApiContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { completeSecondStep, isCancelled } from "../lib/passkeys.js";
import { Icon } from "../ui/Icon.js";

/**
 * Two-step sign-in, step two: the account asks for its passkey after Google, Apple or the email
 * link. The browser needs a tap to show its prompt, so this is a button, not automatic.
 */
export function SecondStep({
  step,
  onDone,
  onRestart,
}: {
  step: SecondStepDto;
  onDone(res: SignInResponse): Promise<void> | void;
  onRestart(): void;
}) {
  const api = useApi();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState(false);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDone(await completeSecondStep(api, step));
    } catch (e) {
      if (isCancelled(e)) setError(t("security.cancelled"));
      else {
        // The pending step is used up by a failed answer: sign in again.
        setUsed(e instanceof ApiError && e.status === 401);
        setError(t("security.secondStep.failed"));
      }
      setBusy(false);
    }
  };
  return (
    <div className="stack" role="region" aria-label={t("security.secondStep.title")}>
      <div className="row" style={{ gap: 10 }}>
        <span className="passkey-badge" aria-hidden>
          <Icon name="lock" size={20} />
        </span>
        <h1 style={{ fontSize: "1.3rem" }}>{t("security.secondStep.title")}</h1>
      </div>
      <p className="muted">{t("security.secondStep.text")}</p>
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {used ? (
        <button type="button" className="btn btn-primary btn-block" onClick={onRestart}>
          {t("security.secondStep.restart")}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={busy}
          onClick={() => void go()}
        >
          {t("security.secondStep.confirm")}
        </button>
      )}
    </div>
  );
}
