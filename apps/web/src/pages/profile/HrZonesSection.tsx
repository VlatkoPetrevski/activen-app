import { HR_ZONE_KEYS, manualZones, type HrZonesDto } from "@activen/contracts";
import {
  anchorsNeeded,
  bpmToPercent,
  DEFAULT_BASIS_PERCENTS,
  VENDORS,
  ZONE_BASES,
  zoneFloorsFromBasis,
  type HrZone,
  type Vendor,
  type ZoneAnchors,
  type ZoneBasis,
} from "@activen/domain";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useApi } from "../../api/ApiContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { VENDOR_NAMES } from "../../lib/vendors.js";
import type { SettingsEditor } from "../../settings/useSettingsEditor.js";
import { SourceChip } from "./PersonalSection.js";
import { Section } from "./Section.js";

const APPS = VENDORS.filter((v): v is Exclude<Vendor, "manual"> => v !== "manual");

/** Garmin's "Based on" labels: international abbreviations, the same in every language. */
export const BASIS_LABELS: Record<ZoneBasis, string> = {
  bpm: "bpm",
  max: "% max HR",
  hrr: "% HRR",
  lthr: "% LTHR",
};

function rangeText(z: HrZone): string {
  if (z.minBpm === null) return `< ${(z.maxBpm ?? 0) + 1}`;
  if (z.maxBpm === null) return `${z.minBpm}+`;
  return `${z.minBpm}–${z.maxBpm}`;
}

/** Four values in the basis' unit from zone floors (bpm), for a form that opens on a basis. */
function valuesFor(basis: ZoneBasis, floors: readonly number[], a: ZoneAnchors): string[] {
  return floors.map((b) => {
    const v = bpmToPercent(basis, b, a);
    return v === null ? "" : String(Math.round(v));
  });
}

/**
 * The zones on one heart-rate scale: five colored bands between resting and maximum heart rate,
 * the bpm where each zone starts, and markers for RHR, LTHR and max HR.
 */
export function ZoneScale({ zones, anchors }: { zones: readonly HrZone[]; anchors: ZoneAnchors }) {
  const { t } = useI18n();
  const floors = zones.slice(1).map((z) => z.minBpm ?? 0);
  // Zone 1 reaches down to rest; drawn at full length it would take half the bar, so it is
  // shown about as wide as the other zones (RHR then sits at the left edge).
  const span = ((floors.at(-1) ?? 170) - (floors[0] ?? 120)) / Math.max(1, floors.length - 1);
  const lo = Math.max(anchors.restingHeartRate ?? 0, (floors[0] ?? 100) - Math.round(span * 1.2));
  const hi = Math.max(anchors.maxHeartRate ?? 0, (floors.at(-1) ?? 170) + Math.round(span * 0.8));
  const pos = (bpm: number) =>
    `${Math.min(100, Math.max(0, ((bpm - lo) / (hi - lo)) * 100)).toFixed(2)}%`;
  const edges = [lo, ...floors, hi];
  const markers = [
    { key: "rhr", label: "RHR", value: anchors.restingHeartRate },
    { key: "lthr", label: "LTHR", value: anchors.lthr },
    { key: "max", label: "max HR", value: anchors.maxHeartRate },
  ].filter((m): m is { key: string; label: string; value: number } => m.value !== null);
  const summary = zones
    .map((z, i) => `Z${i + 1} ${rangeText(z)} bpm`)
    .concat(markers.map((m) => `${m.label} ${m.value}`))
    .join(", ");
  return (
    <figure className="zone-scale" aria-label={`${t("hrZone.scale")}: ${summary}`}>
      <div className="zone-markers" aria-hidden>
        {markers.map((m) => (
          <span key={m.key} className={`zone-marker ${m.key}`} style={{ left: pos(m.value) }}>
            <span className="num">
              {m.label} {m.value}
            </span>
          </span>
        ))}
      </div>
      <div className="zone-bands" aria-hidden>
        {zones.map((z, i) => (
          <span
            key={i}
            className="zone-band"
            style={{
              background: z.color,
              flexGrow: Math.max(1, (edges[i + 1] ?? hi) - (edges[i] ?? lo)),
            }}
          >
            Z{i + 1}
          </span>
        ))}
      </div>
      <div className="zone-ticks num" aria-hidden>
        {floors.map((b, i) => (
          <span key={i} style={{ left: pos(b) }}>
            {b}
          </span>
        ))}
      </div>
    </figure>
  );
}

/**
 * Profile › HR zones. From the sources (by priority, or one app) or the athlete's own, entered
 * the way Garmin does it: in bpm or as % of max HR, of heart-rate reserve or of LTHR. Max and
 * resting HR come from the watch when known and can be overridden here.
 */
export function HrZonesSection({ editor }: { editor: SettingsEditor }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { settings, save, saving } = editor;
  const hr = settings.hrZones;
  const query = useQuery({ queryKey: ["me", "hr-zones"], queryFn: () => api.hrZones() });
  const data: HrZonesDto | undefined = query.data;
  const manual = hr.mode === "manual";
  const [basis, setBasis] = useState<ZoneBasis>(settings.zoneBasis);
  const [values, setValues] = useState<string[]>(["", "", "", ""]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "invalid" | "error">("idle");

  const anchors: ZoneAnchors = useMemo(
    () => ({
      maxHeartRate: data?.maxHeartRate ?? null,
      restingHeartRate: data?.anchors.restingHeartRate.value ?? null,
      lthr: data?.anchors.lthr.value ?? null,
    }),
    [data],
  );

  // The form opens as it was saved; otherwise on the zones in use, in the chosen unit. A refetch
  // with the same zones (after any settings change) leaves what the athlete is typing alone.
  const formKey = data
    ? JSON.stringify([data.basis, data.values, data.zones.map((z) => z.minBpm), anchors])
    : "";
  useEffect(() => {
    if (!data) return;
    setBasis(data.basis);
    if (data.values) setValues(data.values.map(String));
    else {
      const floors = data.zones.slice(1).map((z) => z.minBpm ?? 0);
      setValues(
        floors.length === 4
          ? valuesFor(data.basis, floors, anchors)
          : data.basis === "bpm"
            ? ["", "", "", ""]
            : DEFAULT_BASIS_PERCENTS[data.basis].map(String),
      );
    }
    // Only when what was saved changes (formKey), not on every refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formKey]);

  const numbers = values.map((v) => Number(v.trim().replace(",", ".")));
  const floors = zoneFloorsFromBasis(basis, numbers, anchors);
  const missing = anchorsNeeded(basis).filter((k) => anchors[k] === null);
  const shown = manual && floors ? manualZones(floors) : (data?.zones ?? []);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["me", "hr-zones"] });
  const setMode = async (next: typeof hr) => {
    await save({ hrZones: next });
    await refresh();
  };
  const changeBasis = (next: ZoneBasis) => {
    // Keep the same zones, shown in the new unit (or the defaults when they cannot be shown).
    const current = floors ?? data?.zones.slice(1).map((z) => z.minBpm ?? 0) ?? [];
    const converted = current.length === 4 ? valuesFor(next, current, anchors) : [];
    setValues(
      converted.length === 4 && converted.every(Boolean)
        ? converted
        : next === "bpm"
          ? ["", "", "", ""]
          : DEFAULT_BASIS_PERCENTS[next].map(String),
    );
    setBasis(next);
    setState("idle");
  };
  const customize = async () => {
    setState("idle");
    await setMode({ mode: "manual" });
  };
  const saveOwn = async () => {
    if (!floors) return setState("invalid");
    setState("saving");
    try {
      const next = await api.saveHrZones(floors, { basis, values: numbers });
      queryClient.setQueryData(["me", "hr-zones"], next);
      await editor.save({ hrZones: { mode: "manual" }, zoneBasis: basis, zoneValues: numbers });
      setState("saved");
    } catch {
      setState("error");
    }
  };
  const saveAnchor = (key: "maxHeartRate" | "restingHeartRate" | "lthr", raw: string) => {
    const v = raw.trim() ? Number(raw) : null;
    const [min, max] =
      key === "maxHeartRate" ? [100, 250] : key === "lthr" ? [100, 230] : [25, 120];
    if (v !== null && (!Number.isInteger(v) || v < min || v > max)) return;
    if (v === settings[key]) return;
    void save({ [key]: v }).then(refresh);
  };

  const origin = !data
    ? undefined
    : data.zones.length === 0
      ? t("hrZone.origin.none")
      : data.origin === "manual"
        ? `${t("hrZone.origin.manual")} · ${BASIS_LABELS[data.basis]}`
        : data.origin === "vendor" && data.source
          ? t("hrZone.origin.vendor", { vendor: VENDOR_NAMES[data.source] })
          : t("hrZone.origin.default", { max: data.maxHeartRate ?? "—" });

  const percentOf = (z: HrZone, i: number) => {
    if (data?.basis === "bpm" && manual) return null;
    const b = manual ? basis : "max";
    if (b === "bpm") return null;
    const from = z.minBpm === null ? null : bpmToPercent(b, z.minBpm, anchors);
    const next = shown[i + 1]?.minBpm;
    const to = next === undefined || next === null ? null : bpmToPercent(b, next, anchors);
    if (from === null && to === null) return null;
    if (from === null) return `< ${Math.round(to ?? 0)} ${BASIS_LABELS[b]}`;
    return `${Math.round(from)}${to === null ? "+" : `–${Math.round(to)}`} ${BASIS_LABELS[b]}`;
  };

  const anchorField = (
    key: "maxHeartRate" | "restingHeartRate" | "lthr",
    id: string,
    label: string,
    range: [number, number],
  ) => {
    const s = data?.anchors[key];
    const own = settings[key];
    return (
      <div className="setting-row">
        <span className="label-row">
          <label htmlFor={id}>{label}</label>
          <SourceChip source={s?.source === "own" ? null : (s?.source ?? null)} />
        </span>
        <input
          id={id}
          key={`${id}-${own ?? ""}`}
          className="input num setting-control narrow"
          type="number"
          min={range[0]}
          max={range[1]}
          defaultValue={own ?? ""}
          placeholder={s && s.source !== "own" && s.value !== null ? String(s.value) : ""}
          onBlur={(e) => saveAnchor(key, e.target.value)}
        />
      </div>
    );
  };

  return (
    <Section title={t("profile.hrZones")} info={origin} help="hrZones">
      <div className="stack-l">
        {shown.length > 0 && <ZoneScale zones={shown} anchors={anchors} />}

        <div className="chips" role="group" aria-label={t("hrZone.mode")}>
          <button
            type="button"
            className="chip chip-button"
            aria-pressed={!manual}
            disabled={saving}
            onClick={() => void setMode({ mode: "source" })}
          >
            {t("hrZone.mode.app")}
          </button>
          <button
            type="button"
            className="chip chip-button"
            aria-pressed={manual}
            disabled={saving}
            onClick={() => void customize()}
          >
            {t("hrZone.mode.own")}
          </button>
        </div>

        {!manual && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="setting-row">
              <label htmlFor="hr-app">{t("hrZone.app")}</label>
              <select
                id="hr-app"
                className="input setting-control wide"
                value={hr.mode === "vendor" ? hr.vendor : "auto"}
                disabled={saving}
                onChange={(e) =>
                  void setMode(
                    e.target.value === "auto"
                      ? { mode: "source" }
                      : { mode: "vendor", vendor: e.target.value as Exclude<Vendor, "manual"> },
                  )
                }
              >
                <option value="auto">{t("hrZone.app.auto")}</option>
                {APPS.map((v) => (
                  <option key={v} value={v}>
                    {VENDOR_NAMES[v]}
                  </option>
                ))}
              </select>
            </div>
            {data &&
              (data.fellBack || (data.origin === "garmin_default" && data.zones.length > 0)) && (
                <p className="small muted">
                  {t("hrZone.fellBack", { max: data.maxHeartRate ?? "—" })}
                </p>
              )}
            {data && data.zones.length === 0 && <p className="small muted">{t("hrZone.none")}</p>}
          </div>
        )}

        {manual && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="chips" role="group" aria-label={t("hrZone.basis")}>
              {ZONE_BASES.map((b) => (
                <button
                  key={b}
                  type="button"
                  className="chip chip-button"
                  aria-pressed={basis === b}
                  onClick={() => changeBasis(b)}
                >
                  {BASIS_LABELS[b]}
                </button>
              ))}
            </div>
            <p className="tiny muted">{t(`hrZone.basis.${basis}`)}</p>
            {missing.length > 0 && (
              <p className="small" role="status" style={{ color: "var(--warn)" }}>
                {t("hrZone.needs", {
                  what: missing
                    .map((k) => (k === "maxHeartRate" ? "max HR" : k === "lthr" ? "LTHR" : "RHR"))
                    .join(", "),
                })}
              </p>
            )}
          </div>
        )}

        {data && shown.length > 0 && (
          <ol className="zone-list">
            {shown.map((z, i) => {
              const key = HR_ZONE_KEYS[i];
              const pct = percentOf(z, i);
              return (
                <li key={i} className="zone-row" style={{ borderLeftColor: z.color }}>
                  <span className="zone-num" style={{ background: z.color }}>
                    Z{i + 1}
                  </span>
                  <span className="grow stack" style={{ gap: 0, minWidth: 0 }}>
                    <strong>{key ? t(`hrZone.${key}`) : z.name}</strong>
                    {key && <span className="tiny muted">{t(`hrZone.${key}.hint`)}</span>}
                  </span>
                  {manual && i > 0 ? (
                    <span className="zone-edit">
                      <input
                        className="input num"
                        inputMode="decimal"
                        aria-label={t("hrZone.fromIn", { zone: i + 1, unit: BASIS_LABELS[basis] })}
                        value={values[i - 1] ?? ""}
                        onChange={(e) => {
                          const v = e.target.value;
                          setValues((p) => p.map((x, j) => (j === i - 1 ? v : x)));
                          setState("idle");
                        }}
                      />
                      <span className="tiny muted zone-edit-bpm num">
                        {basis === "bpm" ? "bpm" : z.minBpm !== null ? `${z.minBpm} bpm` : ""}
                      </span>
                    </span>
                  ) : (
                    <span className="stack zone-range-col" style={{ gap: 0 }}>
                      <span className="num small zone-range">{rangeText(z)}</span>
                      {pct && <span className="tiny muted num">{pct}</span>}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {manual && (
          <div className="stack" style={{ gap: 8 }}>
            {state === "invalid" && (
              <p className="small" role="alert" style={{ color: "var(--bad)" }}>
                {t("hrZone.invalid")}
              </p>
            )}
            {state === "error" && (
              <p className="small" role="alert" style={{ color: "var(--bad)" }}>
                {t("common.error")}
              </p>
            )}
            {state === "saved" && (
              <p className="small" role="status">
                {t("hrZone.saved")}
              </p>
            )}
            <div className="row wrap">
              <button
                type="button"
                className="btn btn-primary btn-small"
                disabled={state === "saving"}
                onClick={() => void saveOwn()}
              >
                {t("hrZone.save")}
              </button>
              {basis !== "bpm" && (
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => {
                    setValues(DEFAULT_BASIS_PERCENTS[basis].map(String));
                    setState("idle");
                  }}
                >
                  {t(basis === "lthr" ? "hrZone.defaults" : "hrZone.garminDefaults")}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="setting-group">
          <h3 className="sub-label">{t("hrZone.anchors")}</h3>
          {anchorField("maxHeartRate", "maxhr", "max HR (bpm)", [100, 250])}
          {anchorField("restingHeartRate", "resthr", "RHR (bpm)", [25, 120])}
          {anchorField("lthr", "lthr", "LTHR (bpm)", [100, 230])}
          <p className="tiny muted">{t("hrZone.anchorsHint")}</p>
        </div>
      </div>
    </Section>
  );
}
