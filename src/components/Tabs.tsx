"use client";

/**
 * Tabs that split a long page into a few clear jobs. Follows the WAI-ARIA
 * tabs pattern: arrow keys move between tabs, Home and End jump to the ends,
 * and only the open panel is in the page.
 */
import { useId, useRef, type ReactNode } from "react";

export interface TabDef<T extends string> {
  id: T;
  label: string;
  /** A short count or status shown after the label, such as "3" or "booked". */
  meta?: string;
}

export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  children,
  className,
}: {
  label: string;
  tabs: TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  children: ReactNode;
  className?: string;
}) {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.id === value),
  );

  const move = (to: number) => {
    const i = (to + tabs.length) % tabs.length;
    onChange(tabs[i].id);
    refs.current[i]?.focus();
  };

  return (
    <div className={`tabs ${className ?? ""}`}>
      <div
        className="tabs-list"
        role="tablist"
        aria-label={label}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") move(index + 1);
          else if (e.key === "ArrowLeft") move(index - 1);
          else if (e.key === "Home") move(0);
          else if (e.key === "End") move(tabs.length - 1);
          else return;
          e.preventDefault();
        }}
      >
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${t.id}`}
            className="tabs-tab"
            aria-selected={t.id === value}
            aria-controls={`${base}-panel`}
            tabIndex={t.id === value ? 0 : -1}
            onClick={() => onChange(t.id)}
          >
            {t.label}
            {t.meta && <span className="tabs-meta">{t.meta}</span>}
          </button>
        ))}
      </div>
      <div className="tabs-panel" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${tabs[index].id}`}>
        {children}
      </div>
    </div>
  );
}
