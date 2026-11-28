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
    <button
      type="button"
      className="theme-toggle"
      aria-pressed={night}
      aria-label="Night mode"
      title={night ? "Switch to day" : "Switch to night"}
      onClick={toggle}
    >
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

interface Props {
  /** Home city for the clock. Leave out before a home base is chosen. */
  clock?: { city: string; timeZone: string };
  /** Links to the app's screens; the current one is marked. */
  links?: NavLink[];
  /** An optional second row under the bar. */
  children?: React.ReactNode;
}

export const TopBar = forwardRef<HTMLElement, Props>(function TopBar({ clock, links = [], children }, ref) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  // On phones the links fold into a menu. Close it on Escape or a tap elsewhere.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <header ref={ref} className="topbar">
      <Link href="/" className="logo-link" aria-label="Abroad! home">
        <Logo />
      </Link>
      <div className="topbar-side">
        {links.length > 0 && (
          <div ref={menu} className="topbar-menu" data-open={open}>
            <button type="button" className="topbar-link topbar-menu-btn" aria-expanded={open} aria-controls="screens" onClick={() => setOpen((o) => !o)}>
              <span className="sr-only">Menu, </span>
              {links.find((l) => l.current)?.label ?? "Screens"}
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <nav id="screens" className="topbar-nav" aria-label="Screens">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="topbar-link" aria-current={l.current ? "page" : undefined} onClick={() => setOpen(false)}>
                  {l.label}
                </Link>
              ))}
            </nav>
          </div>
        )}
        {clock && <HomeClock city={clock.city} timeZone={clock.timeZone} />}
        <ThemeToggle />
      </div>
      {children && <div className="topbar-below">{children}</div>}
    </header>
  );
});
