import { useId, useState, type ReactNode } from "react";
import type { HelpTopic } from "../help/topics.js";
import { Icon } from "./Icon.js";
import { InfoButton } from "./InfoButton.js";

/**
 * A compact row that expands in place to show details; the same click collapses it. Collapsed
 * details are inert (not focusable, hidden from screen readers).
 */
export function Segment({
  summary,
  label,
  children,
  defaultOpen = false,
  srTitle,
  help,
}: {
  /**
   * The row's content. As a function it gets the "i" to place itself (next to the main value:
   * the 95, the 7°, the title); otherwise the "i" follows the content.
   */
  summary: ReactNode | ((info: ReactNode) => ReactNode);
  /** Name of the details region (the toggle is named by what it shows). */
  label: string;
  /** Read first by screen readers when the summary is only icons and numbers. */
  srTitle?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  /** A discreet "i" that explains the section and its terms. */
  help?: { topic: HelpTopic; title: string } | undefined;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const summaryId = `${id}-summary`;
  const info = help ? <InfoButton topic={help.topic} title={help.title} /> : null;
  return (
    <section className={`segment${open ? " open" : ""}`}>
      {/* The whole row is one toggle (a button laid over it, named by the row's text); the "i"
          sits in the content above that button, so it is a separate control, not nested. */}
      <div className="segment-headrow">
        <button
          type="button"
          className="segment-toggle"
          aria-expanded={open}
          aria-controls={id}
          aria-labelledby={summaryId}
          onClick={() => setOpen((o) => !o)}
        />
        <div className="segment-head" id={summaryId}>
          {srTitle && <span className="sr-only">{srTitle} </span>}
          <span className="segment-summary">
            {typeof summary === "function" ? (
              summary(info)
            ) : (
              <>
                {summary}
                {info}
              </>
            )}
          </span>
        </div>
        <span className="segment-chevron" aria-hidden>
          <Icon name="chevronDown" size={20} />
        </span>
      </div>
      <div className="segment-body" id={id} role="region" aria-label={label} inert={!open}>
        <div className="segment-inner">
          <div className="segment-content">{children}</div>
        </div>
      </div>
    </section>
  );
}
