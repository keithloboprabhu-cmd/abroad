/**
 * Luggage tags: one topic each, with its headline answer in big type. A board
 * of them replaces a long page; tapping one opens the topic in a drawer.
 */
import type { ReactNode } from "react";

export type TagAccent = "sky" | "coral" | "mint" | "lilac" | "sunflower" | "blue";

export interface TagDef {
  id: string;
  label: string;
  /** The answer, in a few words: "10 sights", "€12", "Apr–May". */
  answer: ReactNode;
  /** One line of context under the answer. */
  sub?: ReactNode;
  icon: keyof typeof ICONS;
  accent: TagAccent;
}

const ICONS = {
  see: "M2 8s2.5-4.5 6-4.5S14 8 14 8s-2.5 4.5-6 4.5S2 8 2 8Zm6 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  bed: "M2 12V4m0 5h12v3M2 9V7.5A1.5 1.5 0 0 1 3.5 6H6v3m0 0h8V8a2 2 0 0 0-2-2H6",
  eat: "M4 2v5a2 2 0 0 0 2 2v5M6 2v4M8 2v5a2 2 0 0 1-2 2M12 14V2c-1.5 1-2 3-2 5h2",
  move: "M4 13 3 14m9-1 1 1M4 3h8a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1Zm-1 5h10M5.5 11h.01M10.5 11h.01",
  night: "M13 9.5A5.5 5.5 0 0 1 6.5 3 5.5 5.5 0 1 0 13 9.5Z",
  know: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12Zm0-8.5h.01M7.25 8H8v3.5h.75",
  when: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-9v1.5m0 9V14m6-6h-1.5m-9 0H2m10.2-4.2-1 1M4.8 11.2l-1 1m8.4 0-1-1M4.8 4.8l-1-1",
  trips: "M2 13 6 4l3 6 2-3 3 6H2Z",
  plane: "m2 9 4-1 3-5h1.5l-1.5 5 3.5-.5L14 6h1l-1 3-1 3h-1l-1.5-1.5L7 11l-1.5 3H4l1-3.5L2 10V9Z",
  money: "M2 5h12v7H2V5Zm6 5.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM4 5V4h8v1",
  calendar: "M3 4h10v9H3V4Zm0 3h10M6 2.5V5m4-2.5V5",
  people: "M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm-4 6c0-2.2 1.8-4 4-4s4 1.8 4 4m1-6a2 2 0 1 0 0-4m1.5 10c0-1.9-1-3.4-2.5-4",
  book: "M3 3h4a2 2 0 0 1 2 2v8a1.5 1.5 0 0 0-1.5-1.5H3V3Zm10 0H9.5",
} as const;

export function TagIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
      <path d={ICONS[name]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TagBoard({ tags, onOpen, label, className }: { tags: TagDef[]; onOpen: (id: string) => void; label: string; className?: string }) {
  return (
    <ul className={`lt-board ${className ?? ""}`} aria-label={label}>
      {tags.map((t) => (
        <li key={t.id}>
          <button type="button" className="lt" data-accent={t.accent} onClick={() => onOpen(t.id)} aria-haspopup="dialog">
            <span className="lt-eyelet" aria-hidden="true" />
            <span className="lt-label">
              <TagIcon name={t.icon} />
              {t.label}
            </span>
            <span className="lt-answer">{t.answer}</span>
            {t.sub && <span className="lt-sub">{t.sub}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A small text button that opens a drawer, for secondary topics. */
export function TagLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="text-link lt-link" onClick={onClick} aria-haspopup="dialog">
      {children}
    </button>
  );
}
