import type { HelpTopic } from "../help/topics.js";
import { InfoButton } from "./InfoButton.js";

/** A heading with the discreet "i" beside it that explains the section. */
export function HelpHeading({
  level = 2,
  topic,
  title,
  className,
  id,
}: {
  level?: 1 | 2 | 3;
  topic: HelpTopic;
  title: string;
  className?: string;
  id?: string;
}) {
  const H = `h${level}` as const;
  return (
    <div className="help-heading">
      <H id={id} className={className}>
        {title}
      </H>
      <InfoButton topic={topic} title={title} />
    </div>
  );
}
