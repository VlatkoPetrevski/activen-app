import type { AdminAiDto, AdminRevenueDto } from "@activen/contracts";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/ApiContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { BarList, ChartCard, Columns, Line, SERIES, StatTile } from "../../ui/charts.js";
import { QueryView } from "../../ui/States.js";
import { TableScroll } from "../../ui/TableScroll.js";

/**
 * Euro amounts from cents with the app's number format ("1.284 €", "18,40 €"): cents only under
 * 100 €. The same formatter as everywhere else, since some browsers lack Macedonian currency data.
 */
export function useMoney() {
  const { f } = useI18n();
  return (cents: number, exact = false) => {
    const euros = cents / 100;
    const digits = exact || Math.abs(cents) < 10_000 ? 2 : 0;
    const text = f.number(euros, digits);
    // Keep two decimals when there are any ("4,90 €", not "4,9 €").
    const fixed = digits === 2 && /[.,]\d$/.test(text) ? `${text}0` : text;
    return `${fixed} €`;
  };
}

/** "дек", "Dec": the first three letters of the month's name. */
const monthLabel = (iso: string, f: { date(d: string, s: "monthYear"): string }) =>
  (f.date(iso, "monthYear").split(" ")[0] ?? iso).slice(0, 3);

function Revenue({
  d,
  countryName,
}: {
  d: AdminRevenueDto;
  countryName(code: string | null): string;
}) {
  const { t, f } = useI18n();
  const money = useMoney();
  const x = d.totals;
  const months = d.months.map((m) => monthLabel(m.month, f));
  const prev = d.months.at(-2)?.mrrCents ?? 0;
  const delta =
    prev > 0
      ? {
          value: (x.mrrCents - prev) / prev,
          text: `${x.mrrCents >= prev ? "+" : "−"}${f.number(Math.abs(((x.mrrCents - prev) / prev) * 100), 1)} %`,
        }
      : null;
  const pctText = (v: number | null) => (v === null ? "—" : `${f.number(v, 1)} %`);
  return (
    <div className="stack-l">
      <div className="kpi-tiles">
        <StatTile
          label="MRR"
          value={money(x.mrrCents)}
          delta={delta}
          detail={t("revenue.arr", { arr: money(x.arrCents) })}
        />
        <StatTile
          label={t("revenue.net")}
          value={money(x.netMrrCents)}
          detail={t("revenue.takeRate", { rate: pctText(x.takeRate) })}
        />
        <StatTile
          label={t("revenue.paying")}
          value={f.number(x.paying, 0)}
          detail={t("revenue.byTier", {
            plan: x.payingPlan,
            coach: x.payingCoach,
            trial: x.trialing,
          })}
        />
        <StatTile
          label="ARPU"
          value={x.arpuCents === null ? "—" : money(x.arpuCents, true)}
          detail={t("revenue.ltv", { ltv: x.ltvCents === null ? "—" : money(x.ltvCents) })}
        />
        <StatTile
          label={t("revenue.churn")}
          value={pctText(x.churn30)}
          goodWhenUp={false}
          detail={t("revenue.churnHint")}
        />
        <StatTile
          label={t("revenue.trialConversion")}
          value={pctText(x.trialConversion90)}
          detail={t("revenue.trialHint")}
        />
      </div>
      <div className="dash-grid">
        <ChartCard
          title={t("revenue.movement")}
          help="adminRevenue"
          subtitle={t("revenue.movementHint")}
          className="span-7"
        >
          <Columns
            categories={months}
            stacked
            label={t("revenue.movement")}
            format={(v) => money(v)}
            series={[
              {
                key: "kept",
                label: t("revenue.kept"),
                values: d.months.map((m) => Math.max(0, m.mrrCents - m.newCents)),
                color: SERIES[0],
              },
              {
                key: "new",
                label: t("revenue.new"),
                values: d.months.map((m) => m.newCents),
                color: SERIES[2],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("revenue.churned")}
          subtitle={t("revenue.churnedHint")}
          className="span-5"
        >
          <Columns
            categories={months}
            label={t("revenue.churned")}
            format={(v) => money(v)}
            series={[
              {
                key: "churned",
                label: t("revenue.churned"),
                values: d.months.map((m) => m.churnedCents),
                color: SERIES[3],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("revenue.netTrend")}
          subtitle={t("revenue.netTrendHint")}
          className="span-6"
        >
          <Line
            categories={months}
            label={t("revenue.netTrend")}
            format={(v) => money(v)}
            series={[
              { key: "mrr", label: "MRR", values: d.months.map((m) => m.mrrCents) },
              {
                key: "net",
                label: t("revenue.net"),
                values: d.months.map((m) => m.netCents),
                color: SERIES[2],
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("revenue.coachMoney")}
          subtitle={t("revenue.coachMoneyHint")}
          className="span-6"
        >
          <dl className="money-list">
            <div>
              <dt>{t("revenue.gmv")}</dt>
              <dd className="num">{money(x.coachGmvCents)}</dd>
            </div>
            <div>
              <dt>{t("revenue.toCoaches")}</dt>
              <dd className="num">{money(x.coachPayoutCents)}</dd>
            </div>
            <div>
              <dt>{t("revenue.ourShare")}</dt>
              <dd className="num">{money(x.coachGmvCents - x.coachPayoutCents)}</dd>
            </div>
          </dl>
          <h3 className="sub-label">{t("revenue.payments30")}</h3>
          <BarList
            label={t("revenue.payments30")}
            rows={[
              {
                key: "paid",
                label: t("revenue.pay.paid", { count: d.payments30.paidCount }),
                value: d.payments30.paidCents,
                display: money(d.payments30.paidCents),
                tone: "good",
              },
              {
                key: "failed",
                label: t("revenue.pay.failed"),
                value: d.payments30.failedCount,
                display: f.number(d.payments30.failedCount, 0),
                tone: "warn",
              },
              {
                key: "refunded",
                label: t("revenue.pay.refunded"),
                value: d.payments30.refundedCents,
                display: money(d.payments30.refundedCents),
                tone: "bad",
              },
              {
                key: "disputed",
                label: t("revenue.pay.disputed"),
                value: d.payments30.disputedCount,
                display: f.number(d.payments30.disputedCount, 0),
                tone: "bad",
              },
            ]}
          />
        </ChartCard>
        <ChartCard
          title={t("revenue.coaches")}
          subtitle={t("revenue.coachesHint")}
          className="span-7"
        >
          {d.coaches.length === 0 ? (
            <p className="small muted">{t("revenue.none")}</p>
          ) : (
            <TableScroll title={t("revenue.coaches")}>
              <table className="team-table">
                <caption className="sr-only">{t("revenue.coaches")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("revenue.coach")}</th>
                    <th scope="col" className="num">
                      {t("revenue.athletes")}
                    </th>
                    <th scope="col" className="num">
                      {t("revenue.gmvShort")}
                    </th>
                    <th scope="col" className="num">
                      {t("revenue.ourShare")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {d.coaches.map((c) => (
                    <tr key={c.name}>
                      <th scope="row">{c.name}</th>
                      <td className="num">{c.athletes}</td>
                      <td className="num">{money(c.gmvCents)}</td>
                      <td className="num">{money(c.feeCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </ChartCard>
        <ChartCard
          title={t("revenue.countries")}
          subtitle={t("revenue.countriesHint")}
          className="span-5"
        >
          {d.countries.length === 0 ? (
            <p className="small muted">{t("revenue.none")}</p>
          ) : (
            <BarList
              label={t("revenue.countries")}
              rows={d.countries.map((c) => ({
                key: c.country ?? "other",
                label: `${countryName(c.country)} · ${c.paying}`,
                value: c.mrrCents,
                display: money(c.mrrCents),
              }))}
            />
          )}
        </ChartCard>
      </div>
      <p className="tiny muted">{t("revenue.note")}</p>
    </div>
  );
}

/** The Revenue tab (ADR-0016): MRR, ActiveN's share, tiers, churn, trials, coaches, countries. */
export function RevenueTab({ countryName }: { countryName(code: string | null): string }) {
  const api = useApi();
  const query = useQuery({
    queryKey: ["admin", "revenue"],
    queryFn: () => api.adminRevenue(),
    refetchInterval: 5 * 60_000,
  });
  return <QueryView query={query}>{(d) => <Revenue d={d} countryName={countryName} />}</QueryView>;
}

function Ai({ d }: { d: AdminAiDto }) {
  const { t, f } = useI18n();
  const usd = (v: number, digits = 2) => `$${f.number(v, digits)}`;
  const used = d.monthlyBudgetUsd > 0 ? (d.spentMonthUsd / d.monthlyBudgetUsd) * 100 : 0;
  const days = d.days.map((x) => `${Number(x.day.slice(8))}.${Number(x.day.slice(5, 7))}`);
  const total = d.feedback.up + d.feedback.down;
  return (
    <div className="stack-l">
      {!d.configured && (
        <div className="alert warn" role="status">
          {t("aiAdmin.notConfigured")}
        </div>
      )}
      <div className="kpi-tiles">
        <StatTile
          label={t("aiAdmin.spent")}
          value={usd(d.spentMonthUsd)}
          detail={t("aiAdmin.budget", {
            budget: usd(d.monthlyBudgetUsd, 0),
            percent: f.number(used, 0),
          })}
        />
        <StatTile
          label={t("aiAdmin.perAdvice")}
          value={d.averageCostUsd === null ? "—" : usd(d.averageCostUsd, 4)}
          detail={d.model}
        />
        <StatTile
          label={t("aiAdmin.today")}
          value={f.number(d.days.at(-1)?.ready ?? 0, 0)}
          detail={t("aiAdmin.failedToday", { count: d.days.at(-1)?.failed ?? 0 })}
        />
        <StatTile
          label={t("aiAdmin.athletes")}
          value={f.number(d.athletes30, 0)}
          detail={t("aiAdmin.consented", { count: d.consented })}
        />
        <StatTile
          label={t("aiAdmin.useful")}
          value={total ? `${f.number((d.feedback.up / total) * 100, 0)} %` : "—"}
          detail={t("aiAdmin.votes", { up: d.feedback.up, down: d.feedback.down })}
        />
      </div>
      <div className="dash-grid">
        <ChartCard
          title={t("aiAdmin.perDay")}
          subtitle={t("aiAdmin.perDayHint")}
          className="span-7"
        >
          <Columns
            categories={days}
            stacked
            label={t("aiAdmin.perDay")}
            series={[
              {
                key: "ready",
                label: t("aiAdmin.ready"),
                values: d.days.map((x) => x.ready),
                color: SERIES[0],
              },
              {
                key: "failed",
                label: t("aiAdmin.failed"),
                values: d.days.map((x) => x.failed),
                color: SERIES[3],
              },
            ]}
          />
        </ChartCard>
        <ChartCard title={t("aiAdmin.cost")} subtitle={t("aiAdmin.costHint")} className="span-5">
          <Line
            categories={days}
            label={t("aiAdmin.cost")}
            format={(v) => usd(v, 3)}
            series={[
              { key: "cost", label: t("aiAdmin.cost"), values: d.days.map((x) => x.costUsd) },
            ]}
          />
        </ChartCard>
      </div>
      <p className="tiny muted">{t("aiAdmin.note")}</p>
    </div>
  );
}

/** The AI tab (ADR-0018): use, cost against the monthly budget, failures and feedback. */
export function AiTab() {
  const api = useApi();
  const query = useQuery({
    queryKey: ["admin", "ai"],
    queryFn: () => api.adminAi(),
    refetchInterval: 5 * 60_000,
  });
  return <QueryView query={query}>{(d) => <Ai d={d} />}</QueryView>;
}
