import type { ReactNode } from "react";
import { useI18n } from "../i18n/I18nContext.js";

/**
 * A wide table that scrolls sideways on narrow screens. The scroll area is a named, focusable
 * region so keyboard users can reach it and scroll with the arrow keys (WCAG 2.1.1; axe
 * "scrollable-region-focusable"). Named "Table: …" so it differs from the card around it.
 */
export function TableScroll({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div
      className="team-table-wrap"
      role="region"
      aria-label={t("common.tableScroll", { title })}
      tabIndex={0}
    >
      {children}
    </div>
  );
}
