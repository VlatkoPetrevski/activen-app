import type { PasskeyDto, SecurityEventDto } from "@activen/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "../../api/api.js";
import { useApi } from "../../api/ApiContext.js";
import { useAuth } from "../../auth/AuthContext.js";
import { useI18n, type T } from "../../i18n/I18nContext.js";
import { createPasskey, isCancelled, passkeysSupported } from "../../lib/passkeys.js";
import { needsReauth, withStepUp } from "../../lib/stepUp.js";
import { Icon } from "../../ui/Icon.js";
import { QueryView } from "../../ui/States.js";
import { Section } from "./Section.js";

const methodText = (t: T, method: string) =>
  method
    .split("+")
    .map((m) => t(`security.method.${m}` as "security.method.email"))
    .join(" + ");

function eventText(t: T, e: SecurityEventDto): string {
  const d = e.details ?? {};
  switch (e.action) {
    case "sign_in":
      return t("security.event.sign_in", {
        method: methodText(t, d.method ?? "email"),
        device: d.device ?? "?",
      });
    case "passkey_added":
      return t("security.event.passkey_added", { name: d.name ?? "" });
    case "passkey_removed":
      return t("security.event.passkey_removed", { name: d.name ?? "" });
    case "require_passkey_on":
      return t("security.event.require_passkey_on");
    case "require_passkey_off":
      return t("security.event.require_passkey_off");
    case "sessions_revoked":
      return t("security.event.sessions_revoked");
  }
}

function PasskeyRow({
  p,
  onRename,
  onRemove,
}: {
  p: PasskeyDto;
  onRename(name: string): void;
  onRemove(): void;
}) {
  const { t, f } = useI18n();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);
  return (
    <div className="list-item">
      <Icon name="key" size={18} />
      {editing ? (
        <form
          className="row grow"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onRename(name.trim());
            setEditing(false);
          }}
        >
          <input
            className="input grow"
            aria-label={t("security.passkey.name")}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-small">
            {t("common.save")}
          </button>
        </form>
      ) : (
        <span className="grow">
          <strong>{p.name}</strong>
          <span className="small muted" style={{ display: "block" }}>
            {p.synced ? t("security.passkey.synced") : t("security.passkey.device")} ·{" "}
            {t("security.passkey.added", { date: f.date(p.createdAt.slice(0, 10), "dayMonth") })}
            {p.lastUsedAt &&
              ` · ${t("security.passkey.used", { date: f.date(p.lastUsedAt.slice(0, 10), "dayMonth") })}`}
          </span>
        </span>
      )}
      {!editing && (
        <>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            aria-label={t("security.passkey.rename", { name: p.name })}
            onClick={() => setEditing(true)}
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            aria-label={t("security.passkey.remove", { name: p.name })}
            onClick={onRemove}
          >
            <Icon name="trash" size={16} />
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Sign-in security: passkeys, two-step sign-in, how this session started and the latest
 * security events. Weakening changes ask for the passkey first (step-up).
 */
export function SecuritySection() {
  const api = useApi();
  const { t, f } = useI18n();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["me", "security"], queryFn: () => api.security() });
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [reauth, setReauth] = useState(false);
  const [busy, setBusy] = useState(false);
  const supported = passkeysSupported(api);

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await withStepUp(api, fn);
      if (success) setMessage({ kind: "success", text: success });
    } catch (e) {
      if (needsReauth(e)) setReauth(true);
      else if (isCancelled(e)) setMessage({ kind: "error", text: t("security.cancelled") });
      else if (e instanceof ApiError && e.status === 409)
        setMessage({ kind: "error", text: t("security.lastPasskey") });
      else setMessage({ kind: "error", text: t("common.error") });
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: ["me", "security"] });
    }
  };

  const data = query.data;
  const info = data
    ? data.requirePasskey
      ? t("security.info.twoStep")
      : data.passkeys.length
        ? t("security.info.passkeys", { count: data.passkeys.length })
        : t("security.info.none")
    : undefined;

  return (
    <Section title={t("security.title")} info={info} help="security">
      <QueryView query={query}>
        {(s) => (
          <>
            <p className="small muted">{t("security.intro")}</p>
            <div className="stack" style={{ gap: 8 }}>
              <h3 className="small strong">{t("security.passkeys")}</h3>
              {s.passkeys.length === 0 ? (
                <p className="small muted">{t("security.passkeys.none")}</p>
              ) : (
                <div className="list">
                  {s.passkeys.map((p) => (
                    <PasskeyRow
                      key={p.id}
                      p={p}
                      onRename={(name) => void run(() => api.renamePasskey(p.id, name))}
                      onRemove={() =>
                        void run(() => api.removePasskey(p.id), t("security.removed"))
                      }
                    />
                  ))}
                </div>
              )}
              {supported ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => void run(() => createPasskey(api), t("security.added"))}
                >
                  <Icon name="plus" size={16} /> {t("security.add")}
                </button>
              ) : (
                <p className="small muted">{t("security.unsupported")}</p>
              )}
            </div>

            <label className="check">
              <input
                type="checkbox"
                checked={s.requirePasskey}
                disabled={busy || s.passkeys.length === 0}
                onChange={(e) =>
                  void run(
                    () => api.setRequirePasskey(e.target.checked),
                    e.target.checked ? t("security.twoStep.on") : t("security.twoStep.off"),
                  )
                }
              />
              <span>
                {t("security.twoStep")}
                <span className="small muted" style={{ display: "block" }}>
                  {t("security.twoStep.hint")}
                </span>
              </span>
            </label>

            <p className="small">
              <Icon name="shield" size={16} />{" "}
              {t("security.session", {
                method: methodText(t, s.session.amr.join("+") || "email"),
              })}
              {s.session.verifiedAt
                ? ` ${t("security.session.verified", {
                    time: `${f.date(s.session.verifiedAt.slice(0, 10), "dayMonth")} ${s.session.verifiedAt.slice(11, 16)} UTC`,
                  })}`
                : ""}
            </p>

            {reauth && (
              <div className="alert info stack" role="status">
                <span>{t("security.reauth")}</span>
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() =>
                    void signOut().then(() =>
                      navigate("/sign-in", { replace: true, state: { from: "/profile" } }),
                    )
                  }
                >
                  {t("security.reauth.action")}
                </button>
              </div>
            )}
            {message && (
              <div
                className={`alert ${message.kind}`}
                role={message.kind === "error" ? "alert" : "status"}
              >
                {message.text}
              </div>
            )}

            <div className="stack" style={{ gap: 6 }}>
              <h3 className="small strong">{t("security.events")}</h3>
              <ul className="event-list">
                {s.events.slice(0, 8).map((e, i) => (
                  <li key={`${e.at}-${i}`}>
                    <span>{eventText(t, e)}</span>
                    <span className="tiny muted num">
                      {f.date(e.at.slice(0, 10), "dayMonth")} {e.at.slice(11, 16)} UTC
                    </span>
                  </li>
                ))}
              </ul>
              <p className="tiny muted">{t("security.events.hint")}</p>
            </div>
          </>
        )}
      </QueryView>
    </Section>
  );
}
