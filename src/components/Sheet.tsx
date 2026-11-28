"use client";

/**
 * A drawer for one topic at a time: from the right on wide screens, from the
 * bottom on phones. Built on <dialog>, so focus stays inside, Esc closes it,
 * and the page behind is inert while it is open.
 */
import { useEffect, useRef, type ReactNode } from "react";

export function Sheet({
  open,
  onClose,
  label,
  head,
  children,
  modal = true,
}: {
  open: boolean;
  onClose: () => void;
  /** What a screen reader announces for the drawer. */
  label: string;
  /** The drawer's title row: a heading, or a topic switcher. */
  head: ReactNode;
  children: ReactNode;
  /** false keeps the page usable beside the drawer, e.g. a map you add places to. */
  modal?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (modal) d.showModal();
      else d.show();
    }
    if (!open && d.open) d.close();
  }, [open, modal]);

  return (
    <dialog
      ref={ref}
      className="sheet-drawer"
      data-modal={modal || undefined}
      onKeyDown={(e) => {
        // A modal dialog closes itself on Esc; a side panel needs telling.
        if (!modal && e.key === "Escape") onClose();
      }}
      aria-label={label}
      onClose={() => open && onClose()}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-drawer-inner">
        <header className="sheet-drawer-head">
          <div className="sheet-drawer-title">{head}</div>
          <button type="button" className="icon-btn sheet-drawer-close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="sheet-drawer-body">{open && children}</div>
      </div>
    </dialog>
  );
}

/**
 * The drawer's title doubles as a switcher, so you can move between topics
 * without closing it. A real <select>, styled as the heading.
 */
export function TopicSwitch<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (id: T) => void; label: string }) {
  return (
    <label className="topic-switch">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
        <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}
