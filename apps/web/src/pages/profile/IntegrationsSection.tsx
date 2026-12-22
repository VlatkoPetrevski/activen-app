import type { ConnectionDto } from "@activen/contracts";
import type { Vendor } from "@activen/domain";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useApi } from "../../api/ApiContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { relativeDay, todayIn } from "../../lib/dates.js";
import { VENDOR_NAMES } from "../../lib/vendors.js";
import type { SettingsEditor } from "../../settings/useSettingsEditor.js";
import { ImportButton, ImportReport, useActivityImport } from "../../training/ImportFiles.js";
import { Icon } from "../../ui/Icon.js";
import { AppRow, ConnectResult, isPolarResult } from "./ConnectedApps.js";
import { Section } from "./Section.js";

/** The apps offered as tiles, most used first (FIT files cover the rest). */
export const INTEGRATION_VENDORS = [
  "garmin",
  "strava",
  "polar",
  "suunto",
  "coros",
  "wahoo",
] as const;
type AppVendor = (typeof INTEGRATION_VENDORS)[number];

/** Brand-neutral monogram colors (no vendor logos: trademarks need the vendor's permission). */
const TILE_COLOR: Record<AppVendor, string> = {
  garmin: "#1E5A5E",
  strava: "#B5482B",
  polar: "#8A2C3B",
  suunto: "#3A4A5C",
  coros: "#5B4A8A",
  wahoo: "#2F6B8A",
};

function tileStatus(c: ConnectionDto | undefined): "connected" | "error" | "available" | "soon" {
  if (!c || !c.available) return c?.connected ? "connected" : "soon";
  if (!c.connected) return "available";
  return c.status === "error" ? "error" : "connected";
}

/**
 * Profile › Integrations: one tile per app. Opening a tile connects it (or says when it is
 * coming) and makes it the main source. Files from a watch and the order in which sources are
 * trusted complete the picture: when the same workout comes from several places, the first in
 * the order is shown.
 */
export function IntegrationsSection({ editor }: { editor: SettingsEditor }) {
  const api = useApi();
  const { t, f } = useI18n();
  const { settings, save, saving } = editor;
  const [params] = useSearchParams();
  const polarParam = params.get("polar");
  const result = isPolarResult(polarParam) ? polarParam : null;
  const [open, setOpen] = useState<AppVendor | null>(result ? "polar" : null);
  const connections = useQuery({
    queryKey: ["me", "connections"],
    queryFn: () => api.connections(),
  });
  const imports = useQuery({ queryKey: ["me", "imports"], queryFn: () => api.imports() });
  const importer = useActivityImport();
  const byVendor = new Map((connections.data ?? []).map((c) => [c.vendor, c]));
  const order = settings.sourcePriority;
  const main = order[0];

  const makeMain = (v: Vendor) =>
    void save({ sourcePriority: [v, ...order.filter((x) => x !== v)] });
  const move = (i: number, dir: -1 | 1) => {
    const next = [...order];
    const [item] = next.splice(i, 1);
    if (!item) return;
    next.splice(i + dir, 0, item);
    void save({ sourcePriority: next });
  };

  const connectedNames = INTEGRATION_VENDORS.filter((v) => byVendor.get(v)?.connected).map(
    (v) => VENDOR_NAMES[v],
  );
  const info = [
    main ? t("integrations.main", { app: VENDOR_NAMES[main] }) : "",
    connectedNames.length ? connectedNames.join(", ") : t("integrations.noneConnected"),
  ]
    .filter(Boolean)
    .join(" · ");

  const last = imports.data?.lastImportAt;
  const lastDay = last ? last.slice(0, 10) : null;
  const rel = lastDay ? relativeDay(lastDay, todayIn(settings.timeZone)) : null;
  const opened = open ? byVendor.get(open) : undefined;

  return (
    <Section
      title={t("integrations.title")}
      help="integrations"
      info={info}
      defaultOpen={result !== null}
    >
      {result && <ConnectResult result={result} />}
      <div className="vendor-grid" role="list">
        {INTEGRATION_VENDORS.map((v) => {
          const status = tileStatus(byVendor.get(v));
          return (
            <div role="listitem" key={v}>
              <button
                type="button"
                className={`vendor-tile ${status}`}
                aria-expanded={open === v}
                aria-controls="vendor-panel"
                onClick={() => setOpen(open === v ? null : v)}
              >
                <span className="vendor-mark" style={{ background: TILE_COLOR[v] }} aria-hidden>
                  {VENDOR_NAMES[v].slice(0, 1)}
                </span>
                <span className="vendor-name">{VENDOR_NAMES[v]}</span>
                <span className="vendor-status">
                  <span
                    className={`conn-dot ${status === "connected" ? "good" : status === "error" ? "warn" : "off"}`}
                    aria-hidden
                  />
                  {t(`integrations.status.${status}`)}
                </span>
                {main === v && (
                  <span className="vendor-main">
                    <Icon name="star" size={12} /> {t("integrations.mainBadge")}
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {open && (
        <div id="vendor-panel" className="vendor-panel stack" aria-label={VENDOR_NAMES[open]}>
          <div className="row-between">
            <h3>{VENDOR_NAMES[open]}</h3>
            {main === open ? (
              <span className="chip">
                <Icon name="star" size={12} /> {t("integrations.isMain")}
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                disabled={saving}
                onClick={() => makeMain(open)}
              >
                <Icon name="star" size={14} /> {t("integrations.makeMain")}
              </button>
            )}
          </div>
          {opened?.available ? (
            <ul className="list" style={{ padding: 0, margin: 0, listStyle: "none" }}>
              <AppRow connection={opened} />
            </ul>
          ) : (
            <p className="small muted">{t("integrations.soonHint", { app: VENDOR_NAMES[open] })}</p>
          )}
          <p className="tiny muted">{t("integrations.mainHint")}</p>
        </div>
      )}

      <div className="stack" style={{ gap: 6 }}>
        <h3 className="sub-label">{t("sources.files")}</h3>
        <div className="list-item">
          <Icon name="file" size={18} />
          <span className="grow small">
            {imports.data ? t("sources.filesSummary", { count: imports.data.imported }) : "…"}
            {lastDay &&
              ` · ${t("sources.lastImport", {
                when: rel ? t(`common.${rel}`).toLocaleLowerCase() : f.date(lastDay, "long"),
              })}`}
          </span>
          <ImportButton
            busy={importer.state.phase === "working"}
            onFiles={(files) => void importer.run(files)}
          />
        </div>
        <p className="small muted">{t("sources.filesHint")}</p>
        <ImportReport state={importer.state} onClose={importer.reset} />
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <h3 className="sub-label">{t("sources.priority")}</h3>
        <p className="small muted">{t("profile.sourcesHint")}</p>
        <ol className="list" style={{ padding: 0, margin: 0, listStyle: "none" }}>
          {order.map((v, i) => (
            <li key={v} className="list-item">
              <span className="chip num">{i + 1}</span>
              <span className="grow">
                {VENDOR_NAMES[v] ?? v}
                {i === 0 && <span className="small muted"> · {t("integrations.mainBadge")}</span>}
              </span>
              <button
                type="button"
                className="icon-btn"
                disabled={saving || i === 0}
                aria-label={`${t("profile.moveUp")}: ${VENDOR_NAMES[v]}`}
                onClick={() => move(i, -1)}
              >
                <Icon name="arrowUp" size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={saving || i === order.length - 1}
                aria-label={`${t("profile.moveDown")}: ${VENDOR_NAMES[v]}`}
                onClick={() => move(i, 1)}
              >
                <Icon name="arrowDown" size={18} />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
