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
  summary: ReactNode;
  /** Name of the details region (the toggle is named by what it shows). */
  label: string;
  /** Read first by screen readers when the summary is only icons and numbers. */
  srTitle?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  /** A discreet "i" beside the row that explains the section and its terms. */
  help?: { topic: HelpTopic; title: string } | undefined;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className={`segment${open ? " open" : ""}`}>
      <div className={`segment-headrow${help ? " with-help" : ""}`}>
        {/* The same row in every section: the "i" at the left edge, the arrow at the right. */}
        {help && <InfoButton topic={help.topic} title={help.title} />}
        <button
          type="button"
          className="segment-head"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
        >
          {srTitle && <span className="sr-only">{srTitle} </span>}
          <span className="segment-summary">{summary}</span>
        </button>
        {/* Part of the row's click area; the button before it is what keyboards and readers use. */}
        <span className="segment-chevron" aria-hidden onClick={() => setOpen((o) => !o)}>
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
