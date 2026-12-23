import type { AdminOverviewDto } from "@activen/contracts";
import type { Formatter } from "@activen/i18n";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/ApiContext.js";
import { useI18n, type T } from "../../i18n/I18nContext.js";
import { vendorName } from "../../lib/vendors.js";
import { BarList, ChartCard, Columns, Donut, Line, SERIES, StatTile } from "../../ui/charts.js";
import { Link } from "react-router";
import { ApiError } from "../../api/api.js";
import { confirmWithPasskey, isCancelled } from "../../lib/passkeys.js";
import { needsStepUp } from "../../lib/stepUp.js";
import { Icon } from "../../ui/Icon.js";
import { QueryView } from "../../ui/States.js";
import { useState } from "react";
import { Tabs } from "../../ui/Tabs.js";
import { HelpHeading } from "../../ui/HelpHeading.js";
import { TableScroll } from "../../ui/TableScroll.js";
import { AiTab, RevenueTab } from "./AdminRevenue.js";

const weekLabel = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const int = (f: Formatter, n: number) => f.number(n, 0);

/** Macedonian names, for browsers whose Intl data has no Macedonian region names. */
const MK_COUNTRIES: Record<string, string> = {
  MK: "Северна Македонија",
  RS: "Србија",
  BG: "Бугарија",
  GR: "Грција",
  AL: "Албанија",
  HR: "Хрватска",
  SI: "Словенија",
  BA: "Босна и Херцеговина",
  ME: "Црна Гора",
  RO: "Романија",
  HU: "Унгарија",
  TR: "Турција",
  AT: "Австрија",
  DE: "Германија",
  CH: "Швајцарија",
  FR: "Франција",
  BE: "Белгија",
  NL: "Холандија",
  LU: "Луксембург",
  GB: "Обединето Кралство",
  IE: "Ирска",
  PT: "Португалија",
  ES: "Шпанија",
  IT: "Италија",
  MT: "Малта",
  CZ: "Чешка",
  SK: "Словачка",
  PL: "Полска",
  DK: "Данска",
  SE: "Шведска",
  NO: "Норвешка",
  FI: "Финска",
  EE: "Естонија",
  LV: "Латвија",
  LT: "Литванија",
  UA: "Украина",
  MD: "Молдавија",
  BY: "Белорусија",
  RU: "Русија",
  CY: "Кипар",
  IS: "Исланд",
  US: "САД",
  CA: "Канада",
  MX: "Мексико",
  CO: "Колумбија",
  PE: "Перу",
  CL: "Чиле",
  AR: "Аргентина",
  BR: "Бразил",
  AE: "ОАЕ",
  IL: "Израел",
  IN: "Индија",
  SG: "Сингапур",
  HK: "Хонг Конг",
  CN: "Кина",
  JP: "Јапонија",
  KR: "Јужна Кореја",
  TH: "Тајланд",
  EG: "Египет",
  ZA: "Јужна Африка",
  KE: "Кенија",
  MA: "Мароко",
  NG: "Нигерија",
  AU: "Австралија",
  NZ: "Нов Зеланд",
};

/** Country name in the reader's language ("MK" → "Северна Македонија"). */
function countryName(locale: string, code: string | null, t: T): string {
  if (!code) return t("admin.region.other");
  if (locale === "mk") return MK_COUNTRIES[code] ?? code;
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Week-over-week change of the last full week, in percent. */
function change(values: number[]): { value: number; text: string } | null {
  const last = values.at(-2);
  const before = values.at(-3);
  if (last === undefined || before === undefined || before === 0) return null;
  const v = Math.round((last / before - 1) * 100);
  return { value: v, text: `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v)}%` };
}

function Overview({ d }: { d: AdminOverviewDto }) {
  const { t, f } = useI18n();
  const x = d.totals;
  const weeks = d.weeks.map((w) => weekLabel(w.weekStart));
  return (
    <div className="stack-l">
      <div className="kpi-tiles">
        <StatTile
          label={t("admin.kpi.users")}
          value={int(f, x.users)}
          detail={t("admin.kpi.new30", { count: x.newUsers30 })}
        />
        <StatTile
          label={t("admin.kpi.signups")}
          value={int(f, x.newUsers7)}
          delta={change(d.weeks.map((w) => w.newAthletes + w.newCoaches))}
          detail={t("admin.kpi.vsWeek")}
        />
        <StatTile
          label={t("admin.kpi.wau")}
          value={int(f, x.active7)}
          delta={change(d.weeks.map((w) => w.activeUsers))}
          detail={t("admin.kpi.ofUsers", { percent: pct(x.active7, x.users) })}
        />
        <StatTile
          label={t("admin.kpi.mau")}
          value={int(f, x.active30)}
          detail={t("admin.kpi.ofUsers", { percent: pct(x.active30, x.users) })}
        />
        <StatTile
          label={t("admin.kpi.stickiness")}
          value={`${pct(x.active1, x.active30)}%`}
          detail={t("admin.kpi.stickinessHint", { dau: int(f, x.active1) })}
        />
        <StatTile
          label={t("admin.kpi.coaches")}
          value={int(f, x.coaches)}
          detail={t("admin.kpi.athletes", { count: x.athletes })}
        />
      </div>
      <div className="dash-grid">
        <ChartCard
          title={t("admin.growth")}
          help="adminGrowth"
          subtitle={t("admin.growth.hint")}
          className="span-6"
        >
          <Line
            categories={weeks}
            label={t("admin.growth")}
            format={(v) => int(f, v)}
            series={[
              { key: "users", label: t("admin.kpi.users"), values: d.weeks.map((w) => w.users) },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.active")}
          help="adminActive"
          subtitle={t("admin.active.hint")}
          className="span-6"
        >
          <Line
            categories={weeks}
            label={t("admin.active")}
            format={(v) => int(f, v)}
            series={[
              {
                key: "active",
                label: t("admin.active.users"),
                values: d.weeks.map((w) => w.activeUsers),
                color: SERIES[2],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.signups")}
          help="adminSignups"
          subtitle={t("admin.signups.hint")}
          className="span-7"
        >
          <Columns
            categories={weeks}
            stacked
            label={t("admin.signups")}
            series={[
              {
                key: "athletes",
                label: t("admin.role.athletes"),
                values: d.weeks.map((w) => w.newAthletes),
                color: SERIES[0],
              },
              {
                key: "coaches",
                label: t("admin.role.coaches"),
                values: d.weeks.map((w) => w.newCoaches),
                color: SERIES[1],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.health")}
          help="adminHealth"
          subtitle={t("admin.health.hint")}
          className="span-5"
        >
          <BarList
            label={t("admin.health")}
            rows={d.sync.events7.map((e) => ({
              key: e.status,
              label: t(`admin.sync.${e.status}` as "admin.sync.processed"),
              value: e.count,
              display: int(f, e.count),
              tone:
                e.status === "failed"
                  ? "bad"
                  : e.status === "pending" || e.status === "processing"
                    ? "warn"
                    : "good",
            }))}
          />
          <p className="small muted">
            {t("admin.health.errors", { count: d.sync.connectionErrors })}
          </p>
        </ChartCard>
      </div>
    </div>
  );
}

function Users({ d }: { d: AdminOverviewDto }) {
  const { t, f } = useI18n();
  const e = d.engagement;
  const u = d.totals.users;
  return (
    <div className="stack-l">
      <div className="dash-grid">
        <ChartCard
          title={t("admin.cohorts")}
          help="adminCohorts"
          subtitle={t("admin.cohorts.hint")}
          className="span-7"
        >
          <TableScroll title={t("admin.cohorts")}>
            <table className="team-table cohort-table">
              <caption className="sr-only">{t("admin.cohorts")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("admin.cohorts.month")}</th>
                  <th scope="col">{t("admin.cohorts.size")}</th>
                  {[1, 2, 3].map((m) => (
                    <th key={m} scope="col">
                      {t("admin.cohorts.after", { months: m })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.cohorts.map((c) => (
                  <tr key={c.month}>
                    <th scope="row">{f.date(c.month, "monthYear")}</th>
                    <td className="num">{int(f, c.size)}</td>
                    {c.retained.map((r, i) => (
                      <td
                        key={i}
                        className={`num${r === null ? "" : ` heat-${Math.min(5, Math.max(1, Math.ceil(r / 20)))}`}`}
                      >
                        {r === null ? "—" : `${r}%`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </ChartCard>
        <ChartCard title={t("admin.roles")} help="adminRoles" className="span-5">
          <Donut
            label={t("admin.roles")}
            format={(v) => int(f, v)}
            centerLabel={t("admin.kpi.users")}
            center={int(f, u)}
            data={[
              {
                key: "athletes",
                label: t("admin.role.athletesOnly"),
                value: Math.max(0, u - d.totals.coaches),
                color: SERIES[0],
              },
              {
                key: "coaches",
                label: t("admin.role.coaches"),
                value: d.totals.coaches,
                color: SERIES[1],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.providers")}
          help="adminProviders"
          subtitle={t("admin.providers.hint")}
          className="span-4"
        >
          <Donut
            label={t("admin.providers")}
            format={(v) => int(f, v)}
            data={d.providers.map((p, i) => ({
              key: p.provider,
              label: t(`admin.provider.${p.provider}`),
              value: p.users,
              color: SERIES[i],
            }))}
          />
        </ChartCard>
        <ChartCard title={t("admin.locales")} help="adminLocales" className="span-4">
          <Donut
            label={t("admin.locales")}
            format={(v) => int(f, v)}
            data={d.locales.map((l, i) => ({
              key: l.locale,
              label: l.locale === "auto" ? t("admin.locale.auto") : l.locale.toUpperCase(),
              value: l.users,
              color: SERIES[i],
            }))}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.engagement")}
          help="adminEngagement"
          subtitle={t("admin.engagement.hint")}
          className="span-4"
        >
          <BarList
            label={t("admin.engagement")}
            max={100}
            rows={[
              {
                key: "goals",
                label: t("admin.engagement.goals"),
                value: pct(e.goals, u),
                display: `${pct(e.goals, u)}%`,
              },
              {
                key: "rem",
                label: t("admin.engagement.reminders"),
                value: pct(e.briefingReminders, u),
                display: `${pct(e.briefingReminders, u)}%`,
              },
              {
                key: "zones",
                label: t("admin.engagement.zones"),
                value: pct(e.manualZones, u),
                display: `${pct(e.manualZones, u)}%`,
              },
              {
                key: "rated",
                label: t("admin.engagement.rated"),
                value: d.activities.rated30 ?? 0,
                display:
                  d.activities.rated30 === null ? "—" : `${Math.round(d.activities.rated30)}%`,
              },
            ]}
          />
          <p className="small muted">
            {t("admin.engagement.wellness", { count: int(f, e.wellnessDays30) })}
          </p>
        </ChartCard>
      </div>
    </div>
  );
}

function Regions({ d }: { d: AdminOverviewDto }) {
  const { t, f, locale } = useI18n();
  return (
    <div className="dash-grid">
      <ChartCard title={t("admin.continents")} help="adminRegions" className="span-5">
        <Donut
          label={t("admin.continents")}
          format={(v) => int(f, v)}
          data={d.continents.map((c, i) => ({
            key: c.continent,
            label: t(`admin.continent.${c.continent}`),
            value: c.users,
            color: SERIES[i],
          }))}
        />
      </ChartCard>
      <ChartCard
        title={t("admin.countries")}
        help="adminRegions"
        subtitle={t("admin.countries.hint")}
        className="span-7"
      >
        <BarList
          label={t("admin.countries")}
          rows={d.regions.slice(0, 12).map((r) => ({
            key: r.country ?? "other",
            label: countryName(locale, r.country, t),
            value: r.users,
            display: int(f, r.users),
          }))}
        />
      </ChartCard>
      <section className="card span-12">
        <TableScroll title={t("admin.regions.table")}>
          <table className="team-table">
            <caption className="chart-title" style={{ textAlign: "left", paddingBottom: 8 }}>
              {t("admin.regions.table")}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t("admin.region.country")}</th>
                <th scope="col">{t("admin.kpi.users")}</th>
                <th scope="col">{t("admin.role.athletes")}</th>
                <th scope="col">{t("admin.role.coaches")}</th>
                <th scope="col">{t("admin.region.new30")}</th>
                <th scope="col">{t("admin.region.share")}</th>
              </tr>
            </thead>
            <tbody>
              {d.regions.map((r) => (
                <tr key={r.country ?? "other"}>
                  <th scope="row" style={{ textAlign: "left", fontWeight: 600 }}>
                    {countryName(locale, r.country, t)}
                  </th>
                  <td className="num">{int(f, r.users)}</td>
                  <td className="num">{int(f, r.athletes)}</td>
                  <td className="num">{int(f, r.coaches)}</td>
                  <td className="num">{int(f, r.newUsers30)}</td>
                  <td className="num">{pct(r.users, d.totals.users)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>
  );
}

function Coaches({ d }: { d: AdminOverviewDto }) {
  const { t, f } = useI18n();
  const c = d.coaching;
  return (
    <div className="stack-l">
      <div className="kpi-tiles">
        <StatTile
          label={t("admin.coach.coaches")}
          value={int(f, c.coaches)}
          detail={t("admin.coach.active", { count: c.activeCoaches })}
        />
        <StatTile
          label={t("admin.coach.average")}
          value={c.averageAthletesPerCoach === null ? "—" : f.number(c.averageAthletesPerCoach, 1)}
          detail={t("admin.coach.averageHint")}
        />
        <StatTile
          label={t("admin.coach.coached")}
          value={`${pct(c.athletesWithCoach, d.totals.athletes)}%`}
          detail={t("admin.coach.coachedHint", { count: int(f, c.athletesWithCoach) })}
        />
        <StatTile
          label={t("admin.coach.invites")}
          value={int(f, c.pendingInvites)}
          detail={t("admin.coach.invitesHint")}
        />
        <StatTile
          label={t("admin.coach.planned")}
          value={int(f, c.plannedSessions30)}
          detail={t("admin.last30")}
        />
        <StatTile
          label={t("admin.coach.comments")}
          value={int(f, c.comments30)}
          detail={t("admin.last30")}
        />
      </div>
      <div className="dash-grid">
        <ChartCard
          title={t("admin.coach.distribution")}
          help="adminCoaches"
          subtitle={t("admin.coach.distributionHint")}
          className="span-6"
        >
          <Columns
            categories={c.distribution.map((b) => b.bucket)}
            label={t("admin.coach.distribution")}
            highlightLast={false}
            series={[
              {
                key: "coaches",
                label: t("admin.role.coaches"),
                values: c.distribution.map((b) => b.coaches),
                color: SERIES[1],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.coach.top")}
          help="adminCoaches"
          subtitle={t("admin.coach.topHint")}
          className="span-6"
        >
          <BarList
            label={t("admin.coach.top")}
            color={SERIES[1]}
            rows={c.top.map((x, i) => ({
              key: `${i}`,
              label: x.name,
              value: x.athletes,
              display: t("admin.coach.athletesN", { count: x.athletes }),
            }))}
          />
        </ChartCard>
      </div>
    </div>
  );
}

function Activity({ d }: { d: AdminOverviewDto }) {
  const { t, f } = useI18n();
  const a = d.activities;
  const weeks = d.weeks.map((w) => weekLabel(w.weekStart));
  const groups = a.byGroup30.slice(0, 6);
  return (
    <div className="stack-l">
      <div className="kpi-tiles">
        <StatTile label={t("admin.act.total")} value={int(f, a.total)} />
        <StatTile
          label={t("admin.act.last30")}
          value={int(f, a.last30)}
          delta={change(d.weeks.map((w) => w.activities))}
          detail={t("admin.kpi.vsWeek")}
        />
        <StatTile
          label={t("admin.act.distance")}
          value={f.distance(a.distance30InMeters, 0)}
          detail={t("admin.last30")}
        />
        <StatTile
          label={t("admin.act.time")}
          value={t("charts.hours", { hours: f.number(a.duration30InSeconds / 3600, 0) })}
          detail={t("admin.last30")}
        />
        <StatTile
          label={t("admin.act.rated")}
          value={a.rated30 === null ? "—" : `${Math.round(a.rated30)}%`}
          detail={t("admin.act.ratedHint")}
        />
      </div>
      <div className="dash-grid">
        <ChartCard
          title={t("admin.act.weekly")}
          help="adminActivity"
          subtitle={t("admin.act.weeklyHint")}
          className="span-7"
        >
          <Columns
            categories={weeks}
            label={t("admin.act.weekly")}
            format={(v) => int(f, v)}
            series={[
              {
                key: "n",
                label: t("admin.act.sessions"),
                values: d.weeks.map((w) => w.activities),
                color: SERIES[0],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.act.sports")}
          help="adminActivity"
          subtitle={t("admin.last30")}
          className="span-5"
        >
          <Donut
            label={t("admin.act.sports")}
            format={(s) => t("charts.hours", { hours: f.number(s / 3600, 0) })}
            data={groups.map((g, i) => ({
              key: g.group,
              label: t(`group.${g.group}` as "group.running"),
              value: g.durationInSeconds,
              color: SERIES[i],
            }))}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.sources")}
          help="adminSources"
          subtitle={t("admin.sources.hint")}
          className="span-6"
        >
          <Donut
            label={t("admin.sources")}
            format={(v) => int(f, v)}
            data={d.sources
              .filter((s) => s.activities30 > 0)
              .slice(0, 6)
              .map((s, i) => ({
                key: s.vendor,
                label: vendorName(s.vendor),
                value: s.activities30,
                color: SERIES[i],
              }))}
          />
        </ChartCard>
        <ChartCard
          title={t("admin.connections")}
          help="adminHealth"
          subtitle={t("admin.connections.hint")}
          className="span-6"
        >
          <BarList
            label={t("admin.connections")}
            rows={d.sources
              .filter((s) => s.connections > 0)
              .map((s) => ({
                key: s.vendor,
                label: vendorName(s.vendor),
                value: s.connections,
                display: s.errors
                  ? `${int(f, s.connections)} · ${t("admin.connections.errors", { count: s.errors })}`
                  : int(f, s.connections),
              }))}
          />
        </ChartCard>
      </div>
    </div>
  );
}

/** Platform data opens after a passkey check (the server asks for one in the last 12 hours). */
function StepUpGate({ onConfirmed }: { onConfirmed(): void }) {
  const api = useApi();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"none" | "cancelled" | "noPasskey" | "failed">("none");
  const confirm = async () => {
    setBusy(true);
    setError("none");
    try {
      await confirmWithPasskey(api);
      onConfirmed();
    } catch (e) {
      setError(
        isCancelled(e)
          ? "cancelled"
          : e instanceof ApiError && e.status === 409
            ? "noPasskey"
            : "failed",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack step-up-card" aria-labelledby="step-up-title">
      <div className="row" style={{ gap: 10 }}>
        <span className="passkey-badge" aria-hidden>
          <Icon name="shield" size={20} />
        </span>
        <h2 id="step-up-title">{t("security.stepUp.title")}</h2>
      </div>
      <p className="muted">{t("security.stepUp.text")}</p>
      {error === "noPasskey" ? (
        <div className="alert info stack" role="status">
          <span>{t("security.stepUp.noPasskey")}</span>
          <Link to="/profile" className="btn btn-primary btn-small">
            {t("security.stepUp.toProfile")}
          </Link>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void confirm()}
        >
          <Icon name="key" size={18} /> {t("security.stepUp.confirm")}
        </button>
      )}
      {(error === "cancelled" || error === "failed") && (
        <div className="alert error" role="alert">
          {t(error === "cancelled" ? "security.cancelled" : "common.error")}
        </div>
      )}
    </section>
  );
}

/** The operators' view of the platform: aggregates only, refreshed every few minutes. */
export function AdminDashboard() {
  const api = useApi();
  const { t, f, locale } = useI18n();
  const query = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => api.adminOverview(),
    refetchInterval: 5 * 60_000,
    retry: (count, e) => !needsStepUp(e) && count < 1,
  });
  return (
    <div className="stack-l">
      <div>
        <HelpHeading level={1} topic="admin" title={t("admin.title")} />
        <p className="muted">{t("admin.subtitle")}</p>
      </div>
      {needsStepUp(query.error) ? (
        <StepUpGate onConfirmed={() => void query.refetch()} />
      ) : (
        <QueryView query={query}>
          {(d) => (
            <>
              <Tabs
                label={t("admin.title")}
                tabs={[
                  { key: "overview", title: t("admin.tab.overview"), content: <Overview d={d} /> },
                  {
                    key: "revenue",
                    title: t("admin.tab.revenue"),
                    content: <RevenueTab countryName={(c) => countryName(locale, c, t)} />,
                  },
                  { key: "users", title: t("admin.tab.users"), content: <Users d={d} /> },
                  { key: "regions", title: t("admin.tab.regions"), content: <Regions d={d} /> },
                  { key: "coaches", title: t("admin.tab.coaches"), content: <Coaches d={d} /> },
                  { key: "activity", title: t("admin.tab.activity"), content: <Activity d={d} /> },
                  { key: "ai", title: "AI", content: <AiTab /> },
                ]}
              />
              <p className="tiny muted">
                {t("admin.generated", {
                  time: `${f.date(d.generatedAt.slice(0, 10), "long")}, ${d.generatedAt.slice(11, 16)} UTC`,
                })}{" "}
                {t("admin.privacy")}
              </p>
            </>
          )}
        </QueryView>
      )}
    </div>
  );
}
