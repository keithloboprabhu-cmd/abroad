"use client";

/**
 * The trip as a board: one column per day, plus the places you picked that
 * are not on a day yet. Drag a card anywhere (by the grip on a phone, or
 * the whole card with a mouse) and it lands exactly where you drop it. Every
 * card also has a Move menu, so nothing needs a drag.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { formatMinutes } from "@/lib/itinerary";
import type { Place } from "@/lib/model";
import { CATEGORY_LABEL } from "./map/glyphs";
import { Menu, type MenuItem } from "./Menu";
import type { Slot } from "./useTripPlan";

export interface BoardCard {
  id: string;
  place: Place;
  /** "09:30", from the schedule, when the card is on a day. */
  time?: string;
  /** A booked time you set. */
  fixed?: boolean;
  problem?: string;
}

export interface BoardColumn {
  slot: Slot;
  title: string;
  sub?: string;
  accent?: string;
  cards: BoardCard[];
  /** How many things on this day need a fix. */
  flags?: number;
  /** Opens the day hour by hour. */
  onOpen?: () => void;
  /** Days spent out of town take no cards. */
  locked?: string;
  /** What an empty column says, in place of the default. */
  empty?: string;
}

interface Drag {
  id: string;
  from: Slot;
  card: BoardCard;
  offX: number;
  offY: number;
  w: number;
  h: number;
}

const slotOf = (v: string): Slot => (v === "picks" ? "picks" : Number(v));
const slotName = (s: Slot) => (s === "picks" ? "your picks" : `day ${s}`);

function Grip() {
  return (
    <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">
      {[3, 8, 13].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="currentColor" />))}
    </svg>
  );
}

function CardBody({ card }: { card: BoardCard }) {
  return (
    <span className="board-text">
      <strong>{card.place.name}</strong>
      <span>
        {card.time && <b className="mono">{card.time}</b>}
        {card.place.custom ? "Your place" : CATEGORY_LABEL[card.place.category]}, {formatMinutes(card.place.minutes)}
        {card.fixed ? ", booked" : ""}
      </span>
    </span>
  );
}

export function DayBoard({
  columns,
  onMove,
  onRemove,
  onSelect,
  label,
}: {
  columns: BoardColumn[];
  onMove: (id: string, slot: Slot, index: number) => void;
  onRemove: (id: string) => void;
  onSelect?: (id: string) => void;
  label: string;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [target, setTarget] = useState<{ slot: Slot; index: number } | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [said, setSaid] = useState("");
  const board = useRef<HTMLDivElement>(null);
  const live = useRef({ drag: null as Drag | null, target: null as { slot: Slot; index: number } | null, x: 0, y: 0 });
  const suppressClick = useRef(false);

  const hit = (x: number, y: number, dragId: string) => {
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-slot]");
    if (!col || col.dataset.locked) return null;
    const cards = [...col.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c.dataset.card !== dragId);
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        index = i;
        break;
      }
    }
    return { slot: slotOf(col.dataset.slot!), index };
  };

  // While dragging: follow the pointer, and scroll the page or the board near their edges.
  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    const tick = () => {
      const { x, y } = live.current;
      const edge = 72;
      if (y < edge) window.scrollBy(0, -Math.ceil((edge - y) / 4));
      else if (y > window.innerHeight - edge) window.scrollBy(0, Math.ceil((y - (window.innerHeight - edge)) / 4));
      const b = board.current;
      if (b && b.scrollWidth > b.clientWidth) {
        const r = b.getBoundingClientRect();
        if (x < r.left + edge) b.scrollLeft -= Math.ceil((r.left + edge - x) / 4);
        else if (x > r.right - edge) b.scrollLeft += Math.ceil((x - (r.right - edge)) / 4);
      }
      const t = hit(x, y, drag.id);
      if (t && (t.slot !== live.current.target?.slot || t.index !== live.current.target?.index)) {
        live.current.target = t;
        setTarget(t);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [drag]);

  const start = (e: ReactPointerEvent<HTMLLIElement>, card: BoardCard, from: Slot, index: number) => {
    if (e.button !== 0) return;
    const el = e.target as Element;
    const onGrip = Boolean(el.closest(".board-grip"));
    // A finger scrolls the page unless it starts on the grip; a mouse can grab the whole card.
    if (e.pointerType !== "mouse" && !onGrip) return;
    // The card's own button can start a drag (a plain click still opens it); its menu cannot.
    if (!onGrip && el.closest("a, select, input, .menu")) return;
    const li = e.currentTarget;
    const rect = li.getBoundingClientRect();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let active = false;

    const move = (ev: PointerEvent) => {
      live.current.x = ev.clientX;
      live.current.y = ev.clientY;
      if (!active && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!active) {
        active = true;
        const d: Drag = { id: card.id, from, card, offX: x0 - rect.left, offY: y0 - rect.top, w: rect.width, h: rect.height };
        live.current.drag = d;
        live.current.target = { slot: from, index };
        setTarget({ slot: from, index });
        setDrag(d);
        document.documentElement.dataset.dragging = "true";
      }
      setPos({ x: ev.clientX, y: ev.clientY });
      // Work out the drop spot now too, so a quick flick lands where it ends.
      const t = hit(ev.clientX, ev.clientY, card.id);
      if (t) {
        live.current.target = t;
        setTarget(t);
      }
      ev.preventDefault();
    };
    const end = (drop: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      delete document.documentElement.dataset.dragging;
      const t = live.current.target;
      if (active) {
        suppressClick.current = true;
        setTimeout(() => (suppressClick.current = false), 0);
        if (drop && t && !(t.slot === from && t.index === index)) {
          onMove(card.id, t.slot, t.index);
          setSaid(`${card.place.name} moved to ${slotName(t.slot)}, position ${t.index + 1}.`);
        } else if (!drop) {
          setSaid(`Move cancelled. ${card.place.name} stays where it was.`);
        }
      }
      live.current.drag = null;
      live.current.target = null;
      setDrag(null);
      setTarget(null);
    };
    const up = (ev: PointerEvent) => {
      // Drop where the pointer is let go, even if no move event came after the last frame.
      if (active) {
        const t = hit(ev.clientX, ev.clientY, card.id);
        if (t) live.current.target = t;
      }
      end(true);
    };
    const cancel = () => end(false);
    const key = (ev: KeyboardEvent) => ev.key === "Escape" && end(false);
    live.current.x = x0;
    live.current.y = y0;
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
  };

  const days = columns.filter((c) => c.slot !== "picks" && !c.locked).map((c) => c.slot as number);
  const menuFor = (card: BoardCard, col: BoardColumn, i: number): (MenuItem | false)[] => [
    i > 0 && { label: "Earlier", onSelect: () => onMove(card.id, col.slot, i - 1) },
    i < col.cards.length - 1 && { label: "Later", onSelect: () => onMove(card.id, col.slot, i + 1) },
    ...days.filter((d) => d !== col.slot).map((d) => ({ label: `To day ${d}`, onSelect: () => onMove(card.id, d, Number.MAX_SAFE_INTEGER) })),
    col.slot !== "picks" && { label: "Back to your picks", hint: "Off the days, still on your list", onSelect: () => onMove(card.id, "picks", Number.MAX_SAFE_INTEGER) },
    { label: "Remove from trip", onSelect: () => onRemove(card.id) },
  ];

  return (
    <div className="board-wrap">
      <div className="day-board" ref={board} role="list" aria-label={label} data-dragging={drag ? "true" : undefined}>
        {columns.map((col) => {
          const visible = col.cards.filter((c) => c.id !== drag?.id);
          const dropAt = drag && target?.slot === col.slot ? Math.min(target.index, visible.length) : -1;
          const rows: ({ kind: "card"; card: BoardCard; i: number } | { kind: "drop" })[] = visible.map((card) => ({ kind: "card" as const, card, i: col.cards.indexOf(card) }));
          if (dropAt >= 0) rows.splice(dropAt, 0, { kind: "drop" });
          return (
            <section
              key={String(col.slot)}
              role="listitem"
              className="board-col"
              data-slot={String(col.slot)}
              data-picks={col.slot === "picks" || undefined}
              data-empty={col.cards.length === 0 || undefined}
              data-accent={col.accent}
              data-locked={col.locked ? "true" : undefined}
              data-target={dropAt >= 0 || undefined}
              aria-label={col.title}
            >
              <header className="board-head">
                {col.onOpen ? (
                  <button type="button" className="board-title" onClick={col.onOpen} aria-label={`${col.title}: see the hours`}>
                    <strong>{col.title}</strong>
                    {col.sub && <span>{col.sub}</span>}
                  </button>
                ) : (
                  <div className="board-title">
                    <strong>{col.title}</strong>
                    {col.sub && <span>{col.sub}</span>}
                  </div>
                )}
                {(col.flags ?? 0) > 0 && (
                  <span className="board-flag" role="img" aria-label={`${col.flags === 1 ? "1 thing" : `${col.flags} things`} to fix`}>
                    !
                  </span>
                )}
              </header>
              {col.locked ? (
                <p className="board-empty">{col.locked}</p>
              ) : (
                <ol className="board-list">
                  {rows.map((r) =>
                    r.kind === "drop" ? (
                      <li key="drop" className="board-drop" style={{ height: drag!.h }} aria-hidden="true" />
                    ) : (
                      <li
                        key={r.card.id}
                        className="board-card"
                        data-card={r.card.id}
                        data-problem={r.card.problem ? "true" : undefined}
                        onPointerDown={(e) => start(e, r.card, col.slot, r.i)}
                        onClickCapture={(e) => {
                          if (suppressClick.current) {
                            e.stopPropagation();
                            e.preventDefault();
                          }
                        }}
                      >
                        <span className="board-grip" aria-hidden="true" title="Drag to move">
                          <Grip />
                        </span>
                        {onSelect ? (
                          <button
                            type="button"
                            className="board-main"
                            onClick={() => onSelect(r.card.id)}
                            aria-label={`${r.card.place.name}${r.card.time ? ` at ${r.card.time}` : ""}: show on the map`}
                          >
                            <CardBody card={r.card} />
                          </button>
                        ) : (
                          <span className="board-main">
                            <CardBody card={r.card} />
                          </span>
                        )}
                        <Menu
                          label=""
                          ariaLabel={`Move ${r.card.place.name}`}
                          className="board-menu"
                          floating
                          icon={
                            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                              <circle cx="3.5" cy="8" r="1.5" fill="currentColor" />
                              <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                              <circle cx="12.5" cy="8" r="1.5" fill="currentColor" />
                            </svg>
                          }
                          items={menuFor(r.card, col, r.i)}
                        />
                      </li>
                    ),
                  )}
                  {rows.length === 0 && <li className="board-empty">{col.empty ?? (col.slot === "picks" ? "Everything you picked is on a day." : "Drag places here.")}</li>}
                </ol>
              )}
            </section>
          );
        })}
      </div>
      {drag && (
        <div className="board-card board-ghost" style={{ width: drag.w, transform: `translate(${pos.x - drag.offX}px, ${pos.y - drag.offY}px)` }} aria-hidden="true">
          <span className="board-grip">
            <Grip />
          </span>
          <span className="board-main">
            <CardBody card={drag.card} />
          </span>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
