"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTheme } from "@/lib/theme";
import { Logo } from "./Logo";
import type { NavLink } from "./nav";

function HomeClock({ city, timeZone }: { city: string; timeZone: string }) {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone });
    const update = () => setTime(fmt.format(new Date()).replace(" ", " "));
    const first = window.setTimeout(update, 0);
    const id = window.setInterval(update, 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [timeZone]);
  return (
    <p className="clock" aria-label={time ? `${city} time, ${time}` : undefined}>
      <span className="clock-city">{city}</span>
      <span className="clock-time">{time ?? "  :  "}</span>
    </p>
  );
}

function ThemeToggle() {
  const theme = useTheme((s) => s.theme);
  const toggle = useTheme((s) => s.toggle);
  const night = theme === "night";
  return (
    <button type="button" className="theme-toggle" aria-pressed={night} aria-label="Night mode" title={night ? "Switch to day" : "Switch to night"} onClick={toggle}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        {night ? (
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="currentColor" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4.6" fill="currentColor" />
            <path
              d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
    </button>
  );
}

/** Small line icons for the bar; on phones they sit above each label. */
const ICONS: Record<string, React.ReactNode> = {
  "/": <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z M9 4v13.5 M15 6.5V20" />,
  "/schedule": <path d="M4 6.5h16v13H4Z M4 10.5h16 M8.5 4v4 M15.5 4v4" />,
  "/city": <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />,
  "/budget": <path d="M3.5 7.5h17v11h-17Z M3.5 11h17 M15.5 15h2" />,
  more: <path d="M5.5 12h.01 M12 12h.01 M18.5 12h.01" />,
};

function NavIcon({ id }: { id: string }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth={id === "more" ? 3.4 : 1.9} strokeLinecap="round" strokeLinejoin="round">
        {ICONS[id]}
      </g>
    </svg>
  );
}

interface Props {
  /** Home city for the clock. Leave out before a home base is chosen. */
  clock?: { city: string; timeZone: string };
  /** Links to the app's screens; the current one is marked. */
  links?: NavLink[];
  /** An optional second row under the bar. */
  children?: React.ReactNode;
}

const ariaCurrent = (l: NavLink) => (l.current === "page" ? "page" : l.current === "section" ? "true" : undefined);

/**
 * The screens: Map, Schedule, Cities and Budget always in view, the rest
 * under More. In the top bar on wide screens, along the bottom on phones.
 */
function Screens({ links }: { links: NavLink[] }) {
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const main = links.filter((l) => l.group === "main");
  const extra = links.filter((l) => l.group === "more");
  const here = extra.find((l) => l.current);

  // Close on Escape (back to the button) or a tap elsewhere.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (!more.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <nav className="screens" aria-label="Screens">
      {main.map((l) => (
        <Link key={l.href} href={l.href} className="topbar-link screens-link" aria-current={ariaCurrent(l)}>
          <NavIcon id={l.href} />
          <span>{l.label}</span>
        </Link>
      ))}
      {extra.length > 0 && (
        <div ref={more} className="screens-more" data-open={open}>
          <button
            ref={button}
            type="button"
            className="topbar-link screens-link"
            aria-expanded={open}
            aria-controls="more-screens"
            data-here={here ? "" : undefined}
            onClick={() => setOpen((o) => !o)}
          >
            <NavIcon id="more" />
            <span>More</span>
            {here && <span className="sr-only">, now on {here.label}</span>}
            <svg className="screens-chev" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <ul id="more-screens" className="screens-menu">
            {extra.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="screens-menu-link" aria-current={ariaCurrent(l)} onClick={() => setOpen(false)}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  );
}

export const TopBar = forwardRef<HTMLElement, Props>(function TopBar({ clock, links = [], children }, ref) {
  return (
    <header ref={ref} className="topbar">
      <Link href="/" className="logo-link" aria-label="Abroad! home">
        <Logo />
      </Link>
      <div className="topbar-side">
        {links.length > 0 && <Screens links={links} />}
        {clock && <HomeClock city={clock.city} timeZone={clock.timeZone} />}
        <ThemeToggle />
      </div>
      {children && <div className="topbar-below">{children}</div>}
    </header>
  );
});
