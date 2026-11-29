import type { WeatherDto } from "@activen/contracts";
import {
  aqiLevel,
  outdoorSuitability,
  weatherCondition,
  type WeatherCondition,
} from "@activen/domain";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Formatter } from "@activen/i18n";
import { useRef, useState } from "react";
import { useApi } from "../api/ApiContext.js";
import { useI18n, type T } from "../i18n/I18nContext.js";
import {
  defaultPlace,
  knownPlaces,
  requestDeviceLocation,
  savePlace,
  type Place,
} from "../lib/location.js";
import { searchPlaces } from "../api/open-meteo.js";
import { aqiColor, bestWindow, isNight } from "../lib/weather.js";
import { Icon, type IconName } from "../ui/Icon.js";
import { Segment } from "../ui/Segment.js";

const ICON: Record<WeatherCondition, IconName> = {
  clear: "sun",
  partly_cloudy: "partlyCloudy",
  cloudy: "cloud",
  fog: "fog",
  drizzle: "rain",
  rain: "rain",
  snow: "snow",
  thunderstorm: "storm",
};

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function WeatherIcon({
  code,
  isDay = true,
  size = 28,
}: {
  code: number;
  isDay?: boolean;
  size?: number;
}) {
  const c = weatherCondition(code);
  const name: IconName = c === "clear" && !isDay ? "moon" : ICON[c];
  const color =
    c === "clear" || c === "partly_cloudy"
      ? "var(--accent)"
      : c === "thunderstorm"
        ? "var(--bad)"
        : "var(--teal)";
  return (
    <span className="weather-icon" style={{ color }} aria-hidden>
      <Icon name={name} size={size} />
    </span>
  );
}

/** The hour, its sky and temperature: the readout's first line. */
function hourHead(t: T, f: Formatter, h: WeatherDto["hourly"][number]): string {
  return `${hh(h.hour)} · ${t(`weather.condition.${weatherCondition(h.weatherCode)}`)} · ${f.temperature(h.temperature)}`;
}

/** The rest of the hour: feels-like, rain, wind, air. */
function hourDetails(t: T, f: Formatter, h: WeatherDto["hourly"][number]): string[] {
  const parts: string[] = [];
  if (h.apparentTemperature !== null && h.apparentTemperature !== undefined)
    parts.push(t("weather.feelsLike", { value: f.temperature(h.apparentTemperature) }));
  if (h.precipitationProbability !== null)
    parts.push(`${t("weather.precip")} ${h.precipitationProbability} %`);
  if (h.windSpeedKmh !== null && h.windSpeedKmh !== undefined)
    parts.push(`${t("weather.wind")} ${f.speed(h.windSpeedKmh / 3.6)}`);
  if (h.europeanAqi !== null)
    parts.push(`${t("weather.aqi")}: ${t(`weather.aqi.${aqiLevel(h.europeanAqi)}`)}`);
  return parts;
}

/** One hour in words: what the slider says. */
function hourText(t: T, f: Formatter, h: WeatherDto["hourly"][number]): string {
  return [hourHead(t, f, h), ...hourDetails(t, f, h)].join(" · ");
}

/**
 * Temperature line with night shading, rain bars and an air-quality strip, hour by hour. The
 * hours stay fixed; drag along the chart (touch or mouse), or use the arrow keys, and the readout
 * above shows that hour: sky, temperature, feels-like, rain, wind and air.
 */
function HourlyChart({ w, nowHour }: { w: WeatherDto; nowHour: number }) {
  const { t, f } = useI18n();
  const hours = w.hourly;
  const nowI = hours.findIndex((h) => h.hour === nowHour);
  const [picked, setPicked] = useState(Math.max(0, nowI));
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const W = 600;
  const H = 170;
  const top = 26;
  const plotH = 86;
  if (hours.length === 0) return null;
  const temps = hours.map((h) => h.temperature);
  const lo = Math.min(...temps) - 1;
  const hi = Math.max(...temps) + 1;
  const x = (i: number) => (i + 0.5) * (W / hours.length);
  const y = (v: number) => top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const line = hours
    .map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(h.temperature).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${x(hours.length - 1)},${top + plotH} L${x(0)},${top + plotH} Z`;
  const slot = W / hours.length;
  const maxI = temps.indexOf(Math.max(...temps));
  const minI = temps.indexOf(Math.min(...temps));
  const sel = Math.min(picked, hours.length - 1);
  const selected = hours[sel];
  if (!selected) return null;
  const pick = (clientX: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const i = Math.floor(((clientX - box.left) / box.width) * hours.length);
    setPicked(Math.max(0, Math.min(hours.length - 1, i)));
  };
  return (
    <div className="hourly-wrap">
      <div className="hourly-readout num" aria-hidden>
        <WeatherIcon code={selected.weatherCode} isDay={!isNight(w, selected.hour)} />
        <span className="stack" style={{ gap: 0 }}>
          <strong className="small">{hourHead(t, f, selected)}</strong>
          <span className="tiny muted">{hourDetails(t, f, selected).join(" · ")}</span>
        </span>
      </div>
      <svg
        ref={svg}
        className="hourly"
        viewBox={`0 0 ${W} ${H}`}
        role="slider"
        tabIndex={0}
        aria-label={t("weather.hourly")}
        aria-valuemin={hours[0]?.hour ?? 0}
        aria-valuemax={hours.at(-1)?.hour ?? 23}
        aria-valuenow={selected.hour}
        aria-valuetext={hourText(t, f, selected)}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          pick(e.clientX);
        }}
        onPointerMove={(e) => {
          // A mouse shows the hour under it; touch and pen while pressed.
          if (dragging.current || e.pointerType === "mouse") pick(e.clientX);
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onKeyDown={(e) => {
          const next =
            e.key === "ArrowRight" || e.key === "ArrowUp"
              ? sel + 1
              : e.key === "ArrowLeft" || e.key === "ArrowDown"
                ? sel - 1
                : e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? hours.length - 1
                    : null;
          if (next === null) return;
          e.preventDefault();
          setPicked(Math.max(0, Math.min(hours.length - 1, next)));
        }}
      >
        {hours.map((h, i) =>
          isNight(w, h.hour) ? (
            <rect
              key={`n${i}`}
              x={i * slot}
              y={top - 6}
              width={slot}
              height={plotH + 6}
              fill="var(--bg-sunken)"
            />
          ) : null,
        )}
        <path d={area} fill="var(--accent)" opacity={0.14} />
        <path
          d={line}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        {hours.map((h, i) =>
          h.precipitationProbability ? (
            <rect
              key={`p${i}`}
              x={i * slot + slot * 0.25}
              y={top + plotH - (h.precipitationProbability / 100) * 30}
              width={slot * 0.5}
              height={(h.precipitationProbability / 100) * 30}
              fill="var(--teal)"
              opacity={0.45}
              rx={2}
            />
          ) : null,
        )}
        {[maxI, minI]
          .filter((i) => i !== sel)
          .map((i) => (
            <g key={`m${i}`}>
              <circle cx={x(i)} cy={y(temps[i] ?? 0)} r={3.5} fill="var(--accent)" />
              <text x={x(i)} y={y(temps[i] ?? 0) - 8} textAnchor="middle" className="hourly-temp">
                {f.temperature(temps[i] ?? 0)}
              </text>
            </g>
          ))}
        {nowI >= 0 && nowI !== sel && (
          <line
            x1={x(nowI)}
            x2={x(nowI)}
            y1={top - 6}
            y2={top + plotH}
            stroke="var(--primary)"
            strokeDasharray="3 3"
            opacity={0.6}
          />
        )}
        {/* The chosen hour: a cursor through the chart, its temperature on the line. */}
        <line
          x1={x(sel)}
          x2={x(sel)}
          y1={top - 6}
          y2={top + plotH + 16}
          stroke="var(--primary)"
          strokeWidth={2}
        />
        <circle
          cx={x(sel)}
          cy={y(selected.temperature)}
          r={5}
          fill="var(--primary)"
          stroke="var(--surface)"
          strokeWidth={2}
        />
        <text
          x={Math.min(Math.max(x(sel), 40), W - 40)}
          y={top - 10}
          textAnchor="middle"
          className="hourly-now"
        >
          {sel === nowI ? `${t("weather.now")} ` : `${hh(selected.hour)} `}
          {f.temperature(selected.temperature)}
        </text>
        {hours.map((h, i) => (
          <rect
            key={`a${i}`}
            x={i * slot + 1}
            y={top + plotH + 8}
            width={slot - 2}
            height={7}
            rx={2}
            fill={aqiColor(h.europeanAqi)}
          />
        ))}
        {hours.map((h, i) =>
          h.hour % 3 === 0 ? (
            <text key={`l${i}`} x={x(i)} y={H - 6} textAnchor="middle" className="hourly-hour">
              {String(h.hour).padStart(2, "0")}
            </text>
          ) : null,
        )}
      </svg>
      <p className="tiny muted">{t("weather.scrubHint")}</p>
    </div>
  );
}

/** Change the weather's city: search by name, or use this device's location. */
function PlacePicker({
  onPick,
  onLocate,
  onClose,
}: {
  onPick(place: Place): void;
  onLocate(): void;
  onClose(): void;
}) {
  const api = useApi();
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const search = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      setResults(api.mode === "demo" ? knownPlaces(q) : await searchPlaces(q, locale));
    } catch {
      setResults(knownPlaces(q));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack place-picker">
      <form
        className="row"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          className="input grow"
          aria-label={t("weather.place.search")}
          placeholder={t("weather.place.placeholder")}
          value={q}
          autoFocus
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          {t("weather.place.find")}
        </button>
      </form>
      {results && results.length === 0 && <p className="small muted">{t("weather.place.none")}</p>}
      {results && results.length > 0 && (
        <ul className="place-results">
          {results.map((p) => (
            <li key={`${p.latitude},${p.longitude}`}>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => onPick(p)}>
                <Icon name="pin" size={14} /> {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row wrap">
        <button type="button" className="btn btn-ghost btn-small" onClick={onLocate}>
          {t("weather.place.device")}
        </button>
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}

export function WeatherSegment({ timeZone }: { timeZone: string }) {
  const api = useApi();
  const { t, f } = useI18n();
  const queryClient = useQueryClient();
  const [place, setPlace] = useState<Place>(() => defaultPlace(timeZone));
  const [locationError, setLocationError] = useState(false);
  const [picking, setPicking] = useState(false);
  const query = useQuery({
    queryKey: ["weather", place.latitude, place.longitude],
    queryFn: () => api.weather(place),
    staleTime: 30 * 60_000,
  });
  const w = query.data;
  if (query.isPending) return <div className="segment skeleton" aria-hidden />;
  if (!w)
    return (
      <div className="segment">
        <div className="segment-head static small muted">{t("weather.unavailable")}</div>
      </div>
    );

  const nowHour = new Date().getHours();
  const nowAqi = w.airQuality?.europeanAqi ?? null;
  const verdict = outdoorSuitability({
    apparentTemperature: w.current.apparentTemperature,
    precipitationProbability: w.today.precipitationProbabilityMax,
    condition: weatherCondition(w.current.weatherCode),
    windSpeedKmh: w.current.windSpeedKmh,
    europeanAqi: nowAqi,
    uvIndex: w.today.uvIndexMax,
  });
  const window = bestWindow(w, nowHour);
  const condition = t(`weather.condition.${weatherCondition(w.current.weatherCode)}`);
  const aqiText = nowAqi === null ? null : t(`weather.aqi.${aqiLevel(nowAqi)}`);
  const outdoorClass = verdict.level === "great" ? "good" : verdict.level === "ok" ? "warn" : "bad";

  const pick = (next: Place) => {
    savePlace(next);
    setPlace(next);
    setPicking(false);
  };
  const locateMe = async () => {
    setPicking(false);
    setLocationError(false);
    try {
      const next = await requestDeviceLocation();
      setPlace(next);
      await queryClient.invalidateQueries({ queryKey: ["weather"] });
    } catch {
      setLocationError(true);
    }
  };

  return (
    <Segment
      label={`${condition}, ${f.temperature(w.current.temperature)}`}
      help={{ topic: "weather", title: t("weather.title") }}
      srTitle={condition}
      summary={(i) => (
        <span className="weather-row">
          <WeatherIcon code={w.current.weatherCode} isDay={w.current.isDay} />
          <span className="weather-temp num">{f.temperature(w.current.temperature)}</span>
          {i}
          <span className="small muted num weather-range">
            ↓{f.temperature(w.today.min)} ↑{f.temperature(w.today.max)}
          </span>
          <span className="weather-chips">
            {aqiText && (
              <span className="chip">
                <span className="dot" style={{ background: aqiColor(nowAqi) }} />
                {t("weather.aqi")}: {aqiText}
              </span>
            )}
            <span className={`chip ${outdoorClass}`}>
              {t("weather.outdoor")}: {t(`weather.outdoor.${verdict.level}`)}
            </span>
          </span>
        </span>
      )}
    >
      <div className="stack">
        <div className="row-between wrap">
          <span className="small">
            <strong>{condition}</strong> ·{" "}
            {t("weather.feelsLike", { value: f.temperature(w.current.apparentTemperature) })}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            aria-label={t("weather.place.edit", { place: w.location.name ?? t("weather.here") })}
            aria-expanded={picking}
            onClick={() => setPicking((v) => !v)}
          >
            <Icon name="pin" size={16} /> {w.location.name ?? t("weather.here")}{" "}
            <Icon name="edit" size={14} />
          </button>
        </div>
        {picking && (
          <PlacePicker
            onPick={pick}
            onLocate={() => void locateMe()}
            onClose={() => setPicking(false)}
          />
        )}
        {locationError && (
          <p className="tiny muted">
            {t("weather.locationFailed", { place: w.location.name ?? "" })}
          </p>
        )}
        <div>
          <span className="eyebrow">{t("weather.hourly")}</span>
          <HourlyChart w={w} nowHour={nowHour} />
        </div>
        <div className="mini-stats">
          <div>
            <Icon name="wind" size={18} />
            <span className="num">{f.windSpeed(w.current.windSpeedKmh)}</span>
            <span className="tiny muted">{t("weather.wind")}</span>
          </div>
          <div>
            <Icon name="sunrise" size={18} />
            <span className="num">{w.today.sunrise}</span>
            <span className="tiny muted">{t("weather.sunrise")}</span>
          </div>
          <div>
            <Icon name="sunset" size={18} />
            <span className="num">{w.today.sunset}</span>
            <span className="tiny muted">{t("weather.sunset")}</span>
          </div>
          <div>
            <Icon name="rain" size={18} />
            <span className="num">{f.percent(w.today.precipitationProbabilityMax ?? 0)}</span>
            <span className="tiny muted">{t("weather.precip")}</span>
          </div>
          <div>
            <Icon name="sun" size={18} />
            <span className="num">{w.today.uvIndexMax ?? "—"}</span>
            <span className="tiny muted">{t("weather.uv")}</span>
          </div>
        </div>
        <div
          className={`alert ${verdict.level === "great" ? "success" : verdict.level === "ok" ? "info" : "error"}`}
        >
          <strong>
            {t("weather.outdoor")}: {t(`weather.outdoor.${verdict.level}`)}
          </strong>
          {verdict.reasons.map((r) => (
            <div key={r} className="small">
              {t(`weather.reason.${r}`)}
            </div>
          ))}
          {window && (
            <div className="small">
              {t("weather.bestWindow", { from: hh(window.from), to: hh(window.to) })}
            </div>
          )}
        </div>
        {w.airQuality && (
          <p className="tiny muted">
            {t("weather.aqi")}: {aqiText} (EAQI {w.airQuality.europeanAqi}) ·{" "}
            {t("weather.particles", {
              pm25: w.airQuality.pm2_5 === null ? "—" : Math.round(w.airQuality.pm2_5),
              pm10: w.airQuality.pm10 === null ? "—" : Math.round(w.airQuality.pm10),
            })}{" "}
            · {t("weather.source")}
          </p>
        )}
      </div>
    </Segment>
  );
}
