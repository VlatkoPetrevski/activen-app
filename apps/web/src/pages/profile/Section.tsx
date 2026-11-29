import type { ReactNode } from "react";
import type { HelpTopic } from "../../help/topics.js";
import { Segment } from "../../ui/Segment.js";

/** A profile section: title and the current value collapsed, the form on expand. */
export function Section({
  title,
  info,
  children,
  defaultOpen = false,
  help,
}: {
  title: string;
  /** Current value shown while collapsed. */
  info?: string | undefined;
  children: ReactNode;
  /** Open on arrival (e.g. back from connecting an app). */
  defaultOpen?: boolean;
  /** What the "i" beside the section explains. */
  help?: HelpTopic;
}) {
  return (
    <Segment
      label={title}
      defaultOpen={defaultOpen}
      help={help ? { topic: help, title } : undefined}
      summary={(i) => (
        <span className="seg-line">
          <span className="seg-title">
            <strong>{title}</strong>
            {i}
          </span>
          {info && <span className="small muted">{info}</span>}
        </span>
      )}
    >
      <div className="stack">{children}</div>
    </Segment>
  );
}
