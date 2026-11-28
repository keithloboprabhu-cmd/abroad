"use client";

/**
 * A "More" button that opens a short list of actions. Closes on a pick, on
 * Esc, or on a click elsewhere; focus returns to the button.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  hint?: string;
  disabled?: boolean;
}

export function Menu({
  label,
  items,
  icon,
  ariaLabel,
  className,
  floating,
}: {
  label: string;
  items: (MenuItem | null | false)[];
  icon?: ReactNode;
  /** For an icon-only button, or to name what the menu acts on. */
  ariaLabel?: string;
  className?: string;
  /** Escape a scrolling parent (the days board): the list floats over the page and follows its button on scroll. */
  floating?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<CSSProperties | undefined>(undefined);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = items.filter((i): i is MenuItem => Boolean(i));

  const up = useRef(false);
  const place = () => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    const right = window.innerWidth - r.right;
    setAt(up.current ? { position: "fixed", bottom: window.innerHeight - r.top + 6, right, top: "auto" } : { position: "fixed", top: r.bottom + 6, right });
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    // A floating list stays pinned to its button while the page or the board scrolls.
    const follow = () => place();
    if (floating) {
      window.addEventListener("scroll", follow, { capture: true, passive: true });
      window.addEventListener("resize", follow);
    }
    root.current?.querySelector<HTMLButtonElement>(".menu-item:not(:disabled)")?.focus({ preventScroll: Boolean(floating) });
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
      if (floating) {
        window.removeEventListener("scroll", follow, { capture: true });
        window.removeEventListener("resize", follow);
      }
    };
  }, [open, floating]);

  const toggle = () => {
    if (!open && floating && button.current) {
      const r = button.current.getBoundingClientRect();
      const below = window.innerHeight - r.bottom;
      // Opens upward when there is more room above.
      up.current = !(below > 280 || below > r.top);
      place();
    }
    setOpen((o) => !o);
  };

  return (
    <div className={`menu ${className ?? ""}`} ref={root}>
      <button
        ref={button}
        type="button"
        className={label ? "btn btn-quiet btn-small menu-btn" : "icon-btn menu-btn"}
        aria-expanded={open}
        aria-controls={id}
        aria-label={ariaLabel}
        onClick={toggle}
      >
        {icon}
        {label}
        {label && (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      {open && (
        <ul className="menu-list" id={id} style={floating ? at : undefined}>
          {list.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                className="menu-item"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  item.onSelect();
                }}
              >
                <span>{item.label}</span>
                {item.hint && <small>{item.hint}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
