import type { ProfileDto } from "@activen/contracts";
import { SEXES, type Sex, type Sourced } from "@activen/domain";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import type { PersonalInput } from "../../api/api.js";
import { useApi } from "../../api/ApiContext.js";
import { useAuth, useMe } from "../../auth/AuthContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { VENDOR_NAMES } from "../../lib/vendors.js";
import { Section } from "./Section.js";

type Field = "givenName" | "familyName" | "birthDate" | "sex" | "heightCm" | "weightKg";
const FIELDS: Field[] = ["givenName", "familyName", "birthDate", "sex", "heightCm", "weightKg"];

const text = (s: Sourced<string | number> | undefined) =>
  s?.value === null || s?.value === undefined ? "" : String(s.value);

/** "из Garmin" beside a value a connected app filled in. */
export function SourceChip({ source }: { source: Sourced<unknown>["source"] }) {
  const { t } = useI18n();
  if (!source || source === "own") return null;
  return (
    <span className="src-chip" title={t("personal.fromAppHint", { app: VENDOR_NAMES[source] })}>
      {t("personal.fromApp", { app: VENDOR_NAMES[source] })}
    </span>
  );
}

/**
 * Personal data. Empty fields show what a connected app reports (marked with its name); typing
 * a value makes it the athlete's own, clearing it brings the app's value back.
 */
export function PersonalSection() {
  const api = useApi();
  const me = useMe();
  const { reload } = useAuth();
  const { t, f } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["me", "profile"], queryFn: () => api.profile() });
  const data: ProfileDto | undefined = query.data;
  const [displayName, setDisplayName] = useState(me.user.displayName);
  const [form, setForm] = useState<Record<Field, string>>(
    () => Object.fromEntries(FIELDS.map((k) => [k, ""])) as Record<Field, string>,
  );
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  // Own values fill the fields; app values stay as placeholders so the source remains visible.
  // Only a change of the saved values refills them, so a refetch never wipes what is typed.
  const ownKey = data
    ? JSON.stringify(FIELDS.map((k) => (data[k].source === "own" ? text(data[k]) : "")))
    : "";
  useEffect(() => {
    if (!data) return;
    setForm(
      Object.fromEntries(
        FIELDS.map((k) => [k, data[k].source === "own" ? text(data[k]) : ""]),
      ) as Record<Field, string>,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownKey]);

  const set = (k: Field, v: string) => {
    setForm((p) => ({ ...p, [k]: v }));
    setState("idle");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!data) return;
    const patch: PersonalInput = {};
    for (const k of FIELDS) {
      const before = data[k].source === "own" ? text(data[k]) : "";
      const now = form[k].trim();
      if (now === before) continue;
      const value =
        now === ""
          ? null
          : k === "heightCm" || k === "weightKg"
            ? Number(now.replace(",", "."))
            : now;
      Object.assign(patch, { [k]: value });
    }
    if (displayName.trim() && displayName.trim() !== me.user.displayName)
      patch.displayName = displayName.trim();
    if (Object.keys(patch).length === 0) return;
    setState("saving");
    try {
      const next = await api.savePersonal(patch);
      queryClient.setQueryData(["me", "profile"], next);
      await queryClient.invalidateQueries({ queryKey: ["me", "hr-zones"] });
      if (patch.displayName || patch.birthDate !== undefined) await reload();
      setState("saved");
    } catch {
      setState("error");
    }
  };

  const ph = (k: Field) => {
    const s = data?.[k];
    if (!s || s.source === "own" || s.value === null) return "";
    if (k === "sex") return "";
    return String(s.value);
  };
  const summary = data
    ? [
        [text(data.givenName), text(data.familyName)].filter(Boolean).join(" "),
        data.heightCm.value ? `${f.number(data.heightCm.value)} cm` : "",
        data.weightKg.value ? `${f.number(data.weightKg.value)} kg` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  const label = (k: Field, htmlFor: string, unit?: string) => (
    <span className="label-row">
      <label htmlFor={htmlFor}>
        {t(`personal.${k}`)}
        {unit && <span className="muted"> ({unit})</span>}
      </label>
      <SourceChip source={data?.[k].source === "own" ? null : (data?.[k].source ?? null)} />
    </span>
  );

  return (
    <Section title={t("personal.title")} info={summary || t("personal.empty")} help="personal">
      <form className="stack-l" onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label htmlFor="display-name">{t("personal.displayName")}</label>
          <input
            id="display-name"
            className="input"
            maxLength={100}
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              setState("idle");
            }}
          />
          <span className="tiny muted">{t("personal.displayNameHint")}</span>
        </div>
        <div className="form-grid">
          <div className="field">
            {label("givenName", "given-name")}
            <input
              id="given-name"
              className="input"
              autoComplete="given-name"
              maxLength={60}
              value={form.givenName}
              placeholder={ph("givenName")}
              onChange={(e) => set("givenName", e.target.value)}
            />
          </div>
          <div className="field">
            {label("familyName", "family-name")}
            <input
              id="family-name"
              className="input"
              autoComplete="family-name"
              maxLength={60}
              value={form.familyName}
              placeholder={ph("familyName")}
              onChange={(e) => set("familyName", e.target.value)}
            />
          </div>
          <div className="field">
            {label("birthDate", "birth-date")}
            <input
              id="birth-date"
              className="input"
              type="date"
              autoComplete="bday"
              min="1900-01-01"
              value={form.birthDate || (data?.birthDate.value ?? "")}
              onChange={(e) => set("birthDate", e.target.value)}
            />
          </div>
          <div className="field">
            {label("sex", "sex")}
            <select
              id="sex"
              className="input"
              value={form.sex || (data?.sex.value ?? "")}
              onChange={(e) => set("sex", e.target.value)}
            >
              <option value="">{t("personal.sex.none")}</option>
              {SEXES.map((s: Sex) => (
                <option key={s} value={s}>
                  {t(`personal.sex.${s}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            {label("heightCm", "height", "cm")}
            <input
              id="height"
              className="input num"
              inputMode="decimal"
              value={form.heightCm}
              placeholder={ph("heightCm")}
              onChange={(e) => set("heightCm", e.target.value)}
            />
          </div>
          <div className="field">
            {label("weightKg", "weight", "kg")}
            <input
              id="weight"
              className="input num"
              inputMode="decimal"
              value={form.weightKg}
              placeholder={ph("weightKg")}
              onChange={(e) => set("weightKg", e.target.value)}
            />
          </div>
        </div>
        <p className="tiny muted">{t("personal.hint")}</p>
        {state === "error" && (
          <p className="small" role="alert" style={{ color: "var(--bad)" }}>
            {t("personal.invalid")}
          </p>
        )}
        {state === "saved" && (
          <p className="small" role="status">
            {t("personal.saved")}
          </p>
        )}
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={state === "saving"}>
            {t("common.save")}
          </button>
        </div>
      </form>
    </Section>
  );
}
