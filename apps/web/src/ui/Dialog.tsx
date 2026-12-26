import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import type { HelpTopic } from "../help/topics.js";
import { Icon } from "./Icon.js";
import { InfoButton } from "./InfoButton.js";

/** Modal sheet (native <dialog>: focus trap, Esc to close, inert background). */
export function Dialog({
  open,
  title,
  onClose,
  children,
  wide = false,
  help,
}: {
  open: boolean;
  title: string;
  /** Wider sheet for tables and charts (activity stats). */
  wide?: boolean;
  onClose(): void;
  children: ReactNode;
  /** What the "i" beside the title explains. */
  help?: HelpTopic;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    } else if (!open && el.open) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`sheet${wide ? " sheet-wide" : ""}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <>
          <div className="sheet-head">
            <div className="help-heading">
              <h2>{title}</h2>
              {help && <InfoButton topic={help} title={title} />}
            </div>
            <button
              type="button"
              className="close-btn"
              onClick={onClose}
              aria-label={t("common.close")}
            >
              <Icon name="close" size={20} />
            </button>
          </div>
          <div className="sheet-body">{children}</div>
        </>
      )}
    </dialog>
  );
}
