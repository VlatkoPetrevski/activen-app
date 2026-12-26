import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HELP, TERM_LABELS, type HelpTopic, type Term } from "../help/topics.js";
import { useI18n } from "../i18n/I18nContext.js";
import { Icon } from "./Icon.js";

const GAP = 6;
const WIDTH = 340;

/**
 * A discreet "i" next to a section's title. It opens a short explanation of the section and of
 * the abbreviations used in it (terms stay in English in every language). Non-modal: Escape, the
 * close button or a click outside close it, and focus returns to the button.
 */
export function InfoButton({ topic, title }: { topic: HelpTopic; title: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // Inside a modal <dialog> only its own subtree is interactive: render the explanation there.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  const terms: readonly Term[] = (HELP[topic] as { terms?: readonly Term[] }).terms ?? [];

  const place = useCallback(() => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(WIDTH, window.innerWidth - 16);
    // Open towards the free side: from the button's left edge, or ending at its right edge.
    const fromLeft = r.left - 8;
    const left =
      fromLeft + width <= window.innerWidth - 8
        ? Math.max(8, fromLeft)
        : Math.max(8, Math.min(r.right + 8 - width, window.innerWidth - width - 8));
    setPos({ top: r.bottom + GAP, left });
  }, []);

  const close = useCallback((focusBack = true) => {
    setOpen(false);
    if (focusBack) button.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    pop.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Close only the explanation, not a dialog around it.
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!pop.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, close, place]);

  const paragraphs = t(`help.${topic}` as never).split("\n\n");
  return (
    <>
      <button
        ref={button}
        type="button"
        className="info-btn"
        // Named through a hidden label, not aria-label: when a row borrows its name from content
        // that holds this "i" (aria-labelledby), the "i" then adds nothing to the row's name.
        aria-labelledby={`${id}-name`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          // Inside a row that opens on click: explain, do not open the row.
          e.stopPropagation();
          setHost(button.current?.closest("dialog") ?? document.body);
          setOpen((o) => !o);
        }}
      >
        <Icon name="info" size={16} />
      </button>
      <span id={`${id}-name`} hidden>
        {t("help.open", { title })}
      </span>
      {open &&
        host &&
        createPortal(
          <div
            ref={pop}
            id={id}
            role="dialog"
            aria-labelledby={`${id}-title`}
            tabIndex={-1}
            className="info-pop"
            style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden" }}
          >
            <div className="info-pop-head">
              <strong id={`${id}-title`}>{title}</strong>
              <button
                type="button"
                className="close-btn"
                aria-label={t("common.close")}
                onClick={() => close()}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            {paragraphs.map((p, i) => (
              <p key={i} className="small">
                {p}
              </p>
            ))}
            {terms.length > 0 && (
              <dl className="info-terms">
                {terms.map((term) => (
                  <div key={term} className="info-term">
                    <dt>{TERM_LABELS[term]}</dt>
                    <dd className="small">{t(`term.${term}` as never)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>,
          host,
        )}
    </>
  );
}
