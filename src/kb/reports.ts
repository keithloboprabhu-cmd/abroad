"use client";

/**
 * "Something wrong or out of date?" reports from students.
 *
 * Until accounts are switched on, a report is kept on this device. Once
 * Supabase is connected each one goes to `kb_reports`, where three open
 * reports on a field put it under review and an admin resolves it. A report's
 * note is never shown to other students and never given to the research
 * model as an instruction.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ReportLike } from "./upkeep";

export type ReportKind = ReportLike["kind"];

export const REPORT_KINDS: { id: ReportKind; label: string }[] = [
  { id: "outdated", label: "Out of date" },
  { id: "wrong", label: "Wrong" },
  { id: "closed", label: "Closed for good" },
  { id: "missing", label: "Something missing" },
  { id: "unsafe", label: "Unsafe advice" },
];

/** The parts of each guide topic a report can point at, as record field paths. */
export const REPORT_PARTS: Record<string, { path: string; label: string }[]> = {
  see: [
    { path: "top_attractions", label: "Top sights" },
    { path: "free_and_cheap", label: "Free and cheap" },
    { path: "hidden_gems", label: "Hidden gems" },
    { path: "student_discounts", label: "Student discounts" },
  ],
  stay: [
    { path: "neighborhoods", label: "Neighborhoods" },
    { path: "costs", label: "Prices for a bed" },
  ],
  eat: [
    { path: "food_drink", label: "Places to eat and drink" },
    { path: "food_drink.typical_prices", label: "Typical prices" },
  ],
  around: [
    { path: "airport_to_center", label: "From the airport" },
    { path: "getting_around.tickets", label: "Tickets and passes" },
    { path: "getting_around", label: "Getting around" },
  ],
  night: [
    { path: "nightlife", label: "Nights out" },
    { path: "alcohol_rules", label: "Drinking rules" },
  ],
  know: [
    { path: "costs.tourist_tax", label: "Tourist tax" },
    { path: "rules_and_fines", label: "Rules and fines" },
    { path: "cannabis", label: "Cannabis laws" },
    { path: "safety", label: "Safety" },
    { path: "practical", label: "Money, plugs and other practical tips" },
    { path: "entry_us_citizens", label: "Entry rules" },
  ],
  when: [
    { path: "seasonality", label: "Weather and seasons" },
    { path: "events_by_month", label: "Events" },
  ],
  trips: [
    { path: "day_trips", label: "Day trips" },
    { path: "weekend_trips_from_here", label: "Weekend trips" },
  ],
  about: [
    { path: "sources", label: "Sources" },
    { path: "general", label: "Something else in this guide" },
  ],
};

export const NOTE_MAX = 500;
/** The same limit the database sets: ten reports a day. */
export const REPORTS_PER_DAY = 10;

export interface LocalReport {
  id: string;
  cityId: string;
  fieldPath: string;
  kind: ReportKind;
  note: string;
  createdAt: string;
}

interface ReportStore {
  reports: LocalReport[];
  /** Saves a report; false when today's limit is reached. */
  add: (r: Omit<LocalReport, "id" | "createdAt">) => boolean;
  remove: (id: string) => void;
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `r-${Date.now().toString(36)}`);

export const useKbReports = create<ReportStore>()(
  persist(
    (set, get) => ({
      reports: [],
      add: (r) => {
        const since = Date.now() - 86_400_000;
        if (get().reports.filter((x) => Date.parse(x.createdAt) > since).length >= REPORTS_PER_DAY) return false;
        set((s) => ({ reports: [...s.reports, { ...r, note: r.note.trim().slice(0, NOTE_MAX), id: newId(), createdAt: new Date().toISOString() }] }));
        return true;
      },
      remove: (id) => set((s) => ({ reports: s.reports.filter((x) => x.id !== id) })),
    }),
    { name: "abroad-kb-reports-v1", version: 1 },
  ),
);
