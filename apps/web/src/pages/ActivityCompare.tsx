import type { MessageKey } from "@activen/i18n";
import { useQueries } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useApi } from "../api/ApiContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { compareColumns, MAX_COMPARE, type CompareKey } from "../lib/compare.js";
import { useMediaQuery } from "../lib/useIsMobile.js";
import { groupOf } from "../lib/plan.js";
import { Icon, SportIcon } from "../ui/Icon.js";
import { HelpHeading } from "../ui/HelpHeading.js";
import { Loading } from "../ui/States.js";

/**
 * Up to five activities of the same kind side by side: the activities on the left, the
 * parameters across the top, the values as a matrix, the best of each column marked.
 */
export function ActivityComparePage() {
  const api = useApi();
  const { t, f } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const ids = (params.get("ids") ?? "").split(",").filter(Boolean).slice(0, MAX_COMPARE);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["me", "activity", id],
      queryFn: () => api.activity(id),
    })),
  });
  // Upright phone: the matrix scrolls sideways, and a hint says turning the phone shows it all.
  const portraitPhone = useMediaQuery("(max-width: 720px) and (orientation: portrait)");

  const back =
    location.key !== "default" ? (
      <button
        type="button"
        className="btn btn-ghost btn-small"
        style={{ alignSelf: "flex-start" }}
        onClick={() => void navigate(-1)}
      >
        <Icon name="chevronLeft" size={16} /> {t("common.back")}
      </button>
    ) : (
      <Link
        to="/activities"
        className="btn btn-ghost btn-small"
        style={{ alignSelf: "flex-start" }}
      >
        <Icon name="chevronLeft" size={16} /> {t("nav.activities")}
      </Link>
    );

  if (results.some((r) => r.isPending)) return <Loading />;
  const list = results.flatMap((r) => (r.data ? [r.data.activity] : []));
  const columns = compareColumns(list);

  const cell = (key: CompareKey, v: number | null): string => {
    if (v === null) return "—";
    switch (key) {
      case "date":
        return "";
      case "distance":
        return f.distance(v, 2);
      case "time":
        return f.duration(v);
      case "pace":
        return f.pace(v);
      case "speed":
        return f.speed(v);
      case "avgHr":
      case "maxHr":
        return f.heartRate(Math.round(v));
      case "rpe":
        return String(v);
      case "elevation":
        return `${f.number(Math.round(v), 0)} m`;
      case "power":
        return `${Math.round(v)} W`;
      case "load":
        return f.number(Math.round(v), 0);
      case "calories":
        return `${f.number(Math.round(v), 0)} kcal`;
    }
  };

  return (
    <div className="stack-l compare-page">
      {back}
      <HelpHeading level={1} topic="compare" title={t("compare.title")} />
      {list.length < 2 ? (
        <p className="muted">{t("compare.needTwo")}</p>
      ) : (
        <>
          {portraitPhone && (
            <p className="compare-rotate small" role="note">
              <Icon name="swap" size={16} /> {t("compare.rotate")}
            </p>
          )}
          <div
            className="compare-scroll"
            tabIndex={0}
            role="region"
            aria-label={t("compare.title")}
          >
            <table className="compare-table num">
              <thead>
                <tr>
                  <th scope="col">{t("compare.activity")}</th>
                  {columns
                    .filter((c) => c.key !== "date")
                    .map((c) => (
                      <th key={c.key} scope="col">
                        {t(`compare.col.${c.key}` as MessageKey)}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {list.map((a, row) => (
                  <tr key={a.id}>
                    <th scope="row">
                      <Link to={`/activities/${a.id}`} className="compare-activity">
                        <SportIcon group={groupOf(a.activityType)} />
                        <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                          <strong className="compare-name">{a.activityName}</strong>
                          <span className="tiny muted">{f.date(a.calendarDate, "dayMonth")}</span>
                        </span>
                      </Link>
                    </th>
                    {columns
                      .filter((c) => c.key !== "date")
                      .map((c) => (
                        <td key={c.key} className={c.best === row ? "best" : undefined}>
                          {cell(c.key, c.values[row] ?? null)}
                          {c.best === row && (
                            <span className="sr-only"> ({t("compare.best")})</span>
                          )}
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted">{t("compare.legend")}</p>
        </>
      )}
    </div>
  );
}
