import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "./Logo";
import { ThemeSync } from "./ThemeSync";
import "./app.css";
import "./ui.css";
import "./schedule.css";

/** A full-screen message for when there is no page to show: a wrong link, or a screen that broke. */
export function Lost({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <main className="page lost">
      <ThemeSync />
      <Link href="/" className="logo-link" aria-label="Abroad! home">
        <Logo />
      </Link>
      <div className="lost-body">
        <h1 className="sheet-title">{title}</h1>
        <p className="sheet-lede">{children}</p>
        <div className="lost-actions">{actions}</div>
      </div>
    </main>
  );
}
