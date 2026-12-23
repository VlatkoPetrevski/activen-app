import type { AiAdviceDto, BriefingDto } from "@activen/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { useApi } from "../api/ApiContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { Icon } from "../ui/Icon.js";

/**
 * The AI-written tip of the morning (ADR-0018), under ActiveN's own advice. The decision stays
 * ActiveN's; this only explains it and says how to carry it out. On the athlete's own card it
 * asks again while the tip is being written and takes a thumbs up or down.
 */
export function AiAdvice({ briefing, own }: { briefing: BriefingDto; own: boolean }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const first = briefing.ai;
  const date = briefing.calendarDate;
  const poll = useQuery({
    queryKey: ["me", "briefing-ai", date],
    queryFn: () => api.briefingAi(date),
    enabled: own && first?.status === "pending",
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 2000 : false),
  });
  const ai: AiAdviceDto | undefined = poll.data ?? first;
  const [feedback, setFeedback] = useState<-1 | 1 | null>(ai?.feedback ?? null);

  if (!ai) return null;
  if (ai.status === "pending")
    return (
      <div className="ai-advice pending" role="status">
        <span className="ai-label">
          <Icon name="sparkles" size={14} /> {t("ai.writing")}
        </span>
      </div>
    );
  if (ai.status === "ready" && ai.text) {
    const send = async (value: -1 | 1) => {
      const next = feedback === value ? null : value;
      setFeedback(next);
      try {
        await api.briefingAiFeedback(date, next);
        await queryClient.invalidateQueries({ queryKey: ["me", "briefing-ai", date] });
      } catch {
        setFeedback(feedback);
      }
    };
    return (
      <div className="ai-advice">
        <span className="ai-label">
          <Icon name="sparkles" size={14} /> {t("ai.title")}
        </span>
        <p className="ai-text">{ai.text}</p>
        <div className="row-between wrap ai-foot">
          <span className="tiny muted">{t("ai.disclaimer")}</span>
          {own ? (
            <span className="row" role="group" aria-label={t("ai.useful")}>
              <button
                type="button"
                className="icon-btn"
                aria-pressed={feedback === 1}
                aria-label={t("ai.up")}
                onClick={() => void send(1)}
              >
                <Icon name="thumbUp" size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-pressed={feedback === -1}
                aria-label={t("ai.down")}
                onClick={() => void send(-1)}
              >
                <Icon name="thumbDown" size={16} />
              </button>
            </span>
          ) : (
            ai.feedback !== null && (
              <span className="tiny muted">
                {t(ai.feedback === 1 ? "ai.ratedUp" : "ai.ratedDown")}
              </span>
            )
          )}
        </div>
      </div>
    );
  }
  if (!own) return null;
  if (ai.status === "off")
    return (
      <p className="small ai-hint">
        <Icon name="sparkles" size={14} /> {t("ai.offHint")}{" "}
        <Link to="/profile">{t("ai.switchOn")}</Link>
      </p>
    );
  if (ai.status === "locked")
    return (
      <p className="small ai-hint">
        <Icon name="sparkles" size={14} /> {t("ai.lockedHint")}
      </p>
    );
  return null;
}
