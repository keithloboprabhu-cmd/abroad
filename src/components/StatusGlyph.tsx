import type { TripStatus } from "@/lib/model";

export const STATUS_LABEL: Record<TripStatus, string> = {
  idea: "Idea",
  planned: "Planned",
  booked: "Booked",
  done: "Done",
};

/**
 * A swatch of exactly what the trip looks like on the globe, so state never
 * relies on color alone: grey dots = idea, thin blue line = planned, heavy
 * red line = booked, gold check = done. An open window is a hollow ring.
 */
export function StatusGlyph({ status }: { status: TripStatus | "open" }) {
  return (
    <svg className="status-glyph" viewBox="0 0 24 12" width="24" height="12" aria-hidden="true">
      {status === "open" && <circle cx="12" cy="6" r="3.6" fill="none" stroke="var(--board-soft)" strokeWidth="1.8" />}
      {status === "idea" && (
        <path d="M3 6h18" fill="none" stroke="var(--board-soft)" strokeWidth="3" strokeLinecap="round" strokeDasharray="0.01 6" />
      )}
      {status === "planned" && (
        <path d="M2.5 6h19" fill="none" stroke="var(--board-line)" strokeWidth="2.5" strokeLinecap="round" />
      )}
      {status === "booked" && (
        <path d="M2.5 6h19" fill="none" stroke="var(--board-booked)" strokeWidth="3" strokeLinecap="round" />
      )}
      {status === "done" && (
        <>
          <circle cx="12" cy="6" r="6" fill="var(--airmail-white)" />
          <circle cx="12" cy="6" r="4.4" fill="var(--sunflower)" />
          <path d="m9.8 6.1 1.5 1.5 2.9-3.1" fill="none" stroke="var(--board)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
