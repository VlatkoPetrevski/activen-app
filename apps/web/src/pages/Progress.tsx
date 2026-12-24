import { useQuery } from "@tanstack/react-query";
import { useApi } from "../api/ApiContext.js";
import { useI18n } from "../i18n/I18nContext.js";
import { ProgressView, type MixLink } from "../training/ProgressView.js";
import { selfTarget } from "../training/target.js";
import type { ActivitiesArrival } from "./Activities.js";
import { useMemo } from "react";
import type { WeekActivities } from "../training/WeeklyExplorer.js";
import { QueryView } from "../ui/States.js";
import { HelpHeading } from "../ui/HelpHeading.js";

export function ProgressPage() {
  const api = useApi();
  const { t } = useI18n();
  // A year of weeks: the week explorer's calendar reaches back that far.
  const query = useQuery({ queryKey: ["me", "progress", 52], queryFn: () => api.progress(52) });
  const activities: WeekActivities = {
    key: ["me", "activities"],
    load: (from, to) => api.activities(from, to),
    href: (a) => `/activities/${a.id}`,
  };
  const plan = useMemo(() => selfTarget(api), [api]);
  // A row of the activity mix opens the activities of that sport, last 4 weeks.
  const mixLink: MixLink = (group) => ({
    to: "/activities",
    state: { group: group as NonNullable<ActivitiesArrival["group"]> } satisfies ActivitiesArrival,
  });
  return (
    <div className="stack-l">
      <HelpHeading level={1} topic="progress" title={t("nav.progress")} />
      <QueryView query={query}>
        {(data) => (
          <ProgressView data={data} activities={activities} plan={plan} mixLink={mixLink} />
        )}
      </QueryView>
    </div>
  );
}
