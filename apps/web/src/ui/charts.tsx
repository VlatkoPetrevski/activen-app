/**
 * Small, dependency-free SVG charts for the dashboards. Rules (see docs/adr/0015):
 * - one value axis per chart (never two scales), recessive grid, thin marks, 2px gaps;
 * - categorical colours in a fixed, validated order (--series-1…8), sequential = one hue;
 * - identity never by colour alone: every chart has a legend or direct labels with values,
 *   a hover/focus tooltip, and a table view for screen readers and exact numbers.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import type { HelpTopic } from "../help/topics.js";
import { InfoButton } from "./InfoButton.js";

export const SERIES = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);
/** Categorical slot i (fixed order, wraps only past 8 — fold to "other" before that). */
export const seriesColor = (i: number) => `var(--series-${(i % 8) + 1})`;

export interface Slice {
  key: string;
  label: string;
  value: number;
  /** Defaults to the slot of the slice's position. */
  color?: string | undefined;
}

/**
 * The chart's real width in CSS pixels, so the SVG is drawn 1:1 (text and marks never stretch).
 * Falls back to 560 where layout is unknown (tests, server rendering).
 */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Exact numbers behind a chart: collapsed under the chart, always in the accessibility tree. */
function TableView({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: ReactNode[][];
}) {
  const { t } = useI18n();
  return (
    <details className="chart-table">
      <summary>{t("charts.table")}</summary>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="num">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Card around a chart: title, optional subtitle, the chart, then its table. */
export function ChartCard({
  title,
  subtitle,
  children,
  className = "",
  action,
  help,
}: {
  title: string;
  /** What the "i" beside the title explains. */
  help?: HelpTopic;
  subtitle?: string;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`card chart-card ${className}`} aria-labelledby={id}>
      <div className="chart-head">
        <div>
          <div className="chart-title-row">
            <h2 id={id} className="chart-title">
              {title}
            </h2>
            {help && <InfoButton topic={help} title={title} />}
          </div>
          {subtitle && <p className="tiny muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
};

/**
 * Part-to-whole of a few categories (≤ 6; fold the rest into "other" before). The legend is the
 * direct label: name, value and share, so colour is never the only key.
 */
export function Donut({
  data,
  label,
  center,
  centerLabel,
  format = (v) => String(v),
}: {
  data: Slice[];
  label: string;
  center?: string;
  centerLabel?: string;
  format?: (value: number) => string;
}) {
  const { f } = useI18n();
  const [hover, setHover] = useState<string | null>(null);
  const shown = data.filter((d) => d.value > 0);
  const total = shown.reduce((s, d) => s + d.value, 0);
  const share = (v: number) => (total ? f.number((v / total) * 100, 0) : "0") + " %";
  const size = 148;
  const r = 58;
  const gap = shown.length > 1 ? 0.035 : 0;
  let a = 0;
  const arcs = shown.map((d, i) => {
    const sweep = (d.value / total) * Math.PI * 2;
    const from = a + gap / 2;
    const to = a + sweep - gap / 2;
    a += sweep;
    return { ...d, color: d.color ?? seriesColor(i), from, to: Math.max(to, from + 0.001) };
  });
  const active = arcs.find((x) => x.key === hover);
  return (
    <div className="donut">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        role="img"
        aria-label={`${label}: ${shown.map((d) => `${d.label} ${format(d.value)} (${share(d.value)})`).join(", ")}`}
      >
        <circle cx={size / 2} cy={size / 2} r={r} className="donut-track" />
        {arcs.length === 1 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={arcs[0]?.color}
            strokeWidth={18}
          />
        ) : (
          arcs.map((x) => (
            <path
              key={x.key}
              d={arc(size / 2, size / 2, r, x.from, x.to)}
              fill="none"
              stroke={x.color}
              strokeWidth={hover === x.key ? 22 : 18}
              strokeLinecap="butt"
              onPointerEnter={() => setHover(x.key)}
              onPointerLeave={() => setHover(null)}
            />
          ))
        )}
        <text x="50%" y="48%" textAnchor="middle" className="donut-value">
          {active ? share(active.value) : (center ?? format(total))}
        </text>
        <text x="50%" y="62%" textAnchor="middle" className="donut-label">
          {active ? active.label : (centerLabel ?? "")}
        </text>
      </svg>
      <ul className="legend">
        {data.map((d, i) => (
          <li
            key={d.key}
            className={hover === d.key ? "on" : ""}
            onPointerEnter={() => setHover(d.key)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="swatch" style={{ background: d.color ?? SERIES[i % SERIES.length] }} />
            <span className="grow">{d.label}</span>
            <span className="num strong">{format(d.value)}</span>
            <span className="num muted share">{d.value > 0 ? share(d.value) : "—"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface ColumnSeries {
  key: string;
  label: string;
  values: number[];
  color?: string | undefined;
  /** Drawn as an outline behind the filled series (e.g. planned vs done). */
  outline?: boolean;
}

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};

/**
 * Columns over categories (weeks). Several series overlap at the same x: an outline series
 * (target) behind a filled one (actual), or stacked fills. One y-axis, three gridlines.
 */
export function Columns({
  categories,
  series,
  label,
  format = (v) => String(Math.round(v)),
  stacked = false,
  height = 180,
  highlightLast = true,
}: {
  categories: string[];
  series: ColumnSeries[];
  label: string;
  format?: (value: number) => string;
  stacked?: boolean;
  height?: number;
  highlightLast?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, width] = useWidth<HTMLDivElement>();
  const pad = { l: 44, r: 8, t: 10, b: 24 };
  const n = categories.length;
  const step = (width - pad.l - pad.r) / Math.max(n, 1);
  const bar = Math.min(28, step * 0.62);
  const filled = series.filter((s) => !s.outline);
  const totals = categories.map((_, i) =>
    stacked
      ? filled.reduce((s, x) => s + (x.values[i] ?? 0), 0)
      : Math.max(0, ...series.map((x) => x.values[i] ?? 0)),
  );
  const max = niceMax(
    Math.max(0, ...totals, ...series.flatMap((s) => (s.outline ? s.values : []))),
  );
  const y = (v: number) => pad.t + (height - pad.t - pad.b) * (1 - v / max);
  const color = (s: ColumnSeries, i: number) => s.color ?? seriesColor(i);
  const ticks = [0, max / 2, max];
  const every = Math.ceil(n / Math.max(2, Math.floor((width - pad.l) / 56)));
  const tip = hover === null ? null : hover;
  return (
    <div className="columns-chart" ref={box} onPointerLeave={() => setHover(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label}
        className="chart-svg"
        style={{ height }}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={width - pad.r}
              y1={y(v)}
              y2={y(v)}
              className={v ? "grid" : "axis"}
            />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="tick">
              {format(v)}
            </text>
          </g>
        ))}
        {categories.map((c, i) => {
          const x = pad.l + step * i + (step - bar) / 2;
          let base = 0;
          return (
            <g key={c} className={hover !== null && hover !== i ? "dim" : ""}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                if (s.outline)
                  return v > 0 ? (
                    <rect
                      key={s.key}
                      x={x - 2}
                      width={bar + 4}
                      y={y(v)}
                      height={Math.max(0, y(0) - y(v))}
                      rx={4}
                      className="col-outline"
                      style={{ stroke: color(s, si) }}
                    />
                  ) : null;
                const from = stacked ? base : 0;
                base = stacked ? base + v : base;
                const top = y(from + v);
                const h = Math.max(0, y(from) - top - (stacked && from > 0 ? 2 : 0));
                return v > 0 ? (
                  <rect
                    key={s.key}
                    x={x}
                    width={bar}
                    y={top}
                    height={h}
                    rx={stacked && from > 0 ? 0 : 4}
                    fill={color(s, si)}
                    opacity={highlightLast && i === n - 1 ? 0.6 : 1}
                  />
                ) : null;
              })}
              {(i % every === 0 || (i === n - 1 && i % every > every / 2)) && (
                <text x={x + bar / 2} y={height - 6} textAnchor="middle" className="tick">
                  {c}
                </text>
              )}
              <rect
                x={pad.l + step * i}
                width={step}
                y={0}
                height={height}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
              />
            </g>
          );
        })}
      </svg>
      {tip !== null && (
        <div
          className="chart-tip"
          style={{ left: `${((pad.l + step * (tip + 0.5)) / width) * 100}%` }}
          role="status"
        >
          <strong>{categories[tip]}</strong>
          {series.map((s, si) => (
            <span key={s.key} className="row" style={{ gap: 6 }}>
              <span
                className={`swatch${s.outline ? " outline" : ""}`}
                style={{
                  background: s.outline ? "transparent" : color(s, si),
                  borderColor: color(s, si),
                }}
              />
              {s.label}: <span className="num">{format(s.values[tip] ?? 0)}</span>
            </span>
          ))}
        </div>
      )}
      {series.length > 1 && (
        <ul className="legend inline">
          {series.map((s, si) => (
            <li key={s.key}>
              <span
                className={`swatch${s.outline ? " outline" : ""}`}
                style={{
                  background: s.outline ? "transparent" : color(s, si),
                  borderColor: color(s, si),
                }}
              />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <TableView
        caption={label}
        head={["", ...series.map((s) => s.label)]}
        rows={categories.map((c, i) => [c, ...series.map((s) => format(s.values[i] ?? 0))])}
      />
    </div>
  );
}

/** A line over time (one series; a second only on the same scale), crosshair tooltip on hover. */
export function Line({
  categories,
  series,
  label,
  format = (v) => String(Math.round(v)),
  height = 170,
  area = true,
}: {
  categories: string[];
  series: { key: string; label: string; values: number[]; color?: string | undefined }[];
  label: string;
  format?: (value: number) => string;
  height?: number;
  area?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, width] = useWidth<HTMLDivElement>();
  const pad = { l: 44, r: 10, t: 10, b: 24 };
  const n = categories.length;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const every = Math.ceil(n / Math.max(2, Math.floor((width - pad.l) / 56)));
  const x = (i: number) => pad.l + ((width - pad.l - pad.r) * i) / Math.max(n - 1, 1);
  const y = (v: number) => pad.t + (height - pad.t - pad.b) * (1 - v / max);
  const gid = useId().replace(/:/g, "");
  return (
    <div className="columns-chart" ref={box} onPointerLeave={() => setHover(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label}
        className="chart-svg"
        style={{ height }}
      >
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={width - pad.r}
              y1={y(v)}
              y2={y(v)}
              className={v ? "grid" : "axis"}
            />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="tick">
              {format(v)}
            </text>
          </g>
        ))}
        {series.map((s, si) => {
          const c = s.color ?? seriesColor(si);
          const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
          return (
            <g key={s.key}>
              {area && si === 0 && (
                <>
                  <defs>
                    <linearGradient id={`${gid}-${si}`} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor={c} stopOpacity="0.22" />
                      <stop offset="1" stopColor={c} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <polygon
                    points={`${x(0)},${y(0)} ${pts} ${x(n - 1)},${y(0)}`}
                    fill={`url(#${gid}-${si})`}
                  />
                </>
              )}
              <polyline
                points={pts}
                fill="none"
                stroke={c}
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {hover !== null && (
                <circle
                  cx={x(hover)}
                  cy={y(s.values[hover] ?? 0)}
                  r={4.5}
                  fill={c}
                  className="dot-ring"
                />
              )}
            </g>
          );
        })}
        {categories.map((c, i) => (
          <g key={c}>
            {(i % every === 0 || (i === n - 1 && i % every > every / 2)) && (
              <text x={x(i)} y={height - 6} textAnchor="middle" className="tick">
                {c}
              </text>
            )}
            <rect
              x={x(i) - width / n / 2}
              width={width / n}
              y={0}
              height={height}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
            />
          </g>
        ))}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} className="crosshair" />
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / width) * 100}%` }} role="status">
          <strong>{categories[hover]}</strong>
          {series.map((s, si) => (
            <span key={s.key} className="row" style={{ gap: 6 }}>
              <span className="swatch" style={{ background: s.color ?? SERIES[si] }} />
              {s.label}: <span className="num">{format(s.values[hover] ?? 0)}</span>
            </span>
          ))}
        </div>
      )}
      {series.length > 1 && (
        <ul className="legend inline">
          {series.map((s, si) => (
            <li key={s.key}>
              <span className="swatch" style={{ background: s.color ?? SERIES[si] }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <TableView
        caption={label}
        head={["", ...series.map((s) => s.label)]}
        rows={categories.map((c, i) => [c, ...series.map((s) => format(s.values[i] ?? 0))])}
      />
    </div>
  );
}

/** Ranked horizontal bars with the value written at the end (labels carry identity). */
export function BarList({
  rows,
  label,
  max,
  color = SERIES[0],
}: {
  rows: {
    key: string;
    label: ReactNode;
    value: number;
    display: string;
    tone?: "good" | "warn" | "bad";
  }[];
  label: string;
  max?: number;
  color?: string | undefined;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bar-list" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track" aria-hidden>
            <span
              className={`bar-fill${r.tone ? ` ${r.tone}` : ""}`}
              style={{
                width: `${Math.max(0, Math.min(100, (r.value / top) * 100))}%`,
                ...(r.tone ? {} : { background: color }),
              }}
            />
          </span>
          <span className="num bar-value">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}

/** Rows × columns of counts on one sequential hue (light = few, dark = many). */
export function Heatmap({
  rows,
  columns,
  values,
  label,
}: {
  rows: string[];
  columns: string[];
  values: number[][];
  label: string;
}) {
  const max = Math.max(1, ...values.flat());
  const step = (v: number) => (v === 0 ? 0 : Math.min(5, Math.ceil((v / max) * 5)));
  return (
    <div className="heatmap-wrap">
      <table className="heatmap" aria-label={label}>
        <thead>
          <tr>
            <td />
            {columns.map((c) => (
              <th key={c} scope="col" className="tiny muted">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r}>
              <th scope="row" className="tiny muted">
                {r}
              </th>
              {columns.map((c, j) => {
                const v = values[i]?.[j] ?? 0;
                return (
                  <td key={c} className={`heat-${step(v)}`} title={`${r} · ${c}: ${v}`}>
                    <span className="num">{v || ""}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A headline number with its change; the arrow and sign carry direction, not colour alone. */
export function StatTile({
  label,
  value,
  detail,
  delta,
  goodWhenUp = true,
}: {
  label: string;
  value: string;
  detail?: string;
  /** Change in percent or points, already formatted with a sign by the caller. */
  delta?: { value: number; text: string } | null;
  goodWhenUp?: boolean;
}) {
  const tone =
    !delta || delta.value === 0 ? "flat" : delta.value > 0 === goodWhenUp ? "good" : "bad";
  return (
    <div className="kpi-tile stat-tile">
      <span className="label">{label}</span>
      <span className="value num">{value}</span>
      {(delta || detail) && (
        <span className="tiny muted stat-sub">
          {delta && (
            <span className={`delta ${tone}`}>
              <span aria-hidden>{delta.value > 0 ? "▲" : delta.value < 0 ? "▼" : "■"}</span>{" "}
              {delta.text}
            </span>
          )}
          {detail}
        </span>
      )}
    </div>
  );
}
