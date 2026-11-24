import type { TripStatus } from "@/lib/model";

export const STATUS_LABEL: Record<TripStatus, string> = {
  idea: "Idea",
  planned: "Planned",
  booked: "Booked",
  done: "Done",
};

/**
 * A swatch of exactly what the trip looks like on the globe, so state never
 * relies on color alone: grey dots = idea, blue line = planned, airmail
 * ribbon = booked, sticker = done.
 */
export function StatusGlyph({ status }: { status: TripStatus }) {
  return (
    <svg className="status-glyph" viewBox="0 0 24 12" width="24" height="12" aria-hidden="true">
      {status === "idea" && (
        <path d="M3 6h18" fill="none" stroke="var(--board-soft)" strokeWidth="3" strokeLinecap="round" strokeDasharray="0.01 6" />
      )}
      {status === "planned" && (
        <path d="M2.5 6h19" fill="none" stroke="var(--board-line)" strokeWidth="3" strokeLinecap="round" />
      )}
      {status === "booked" && (
        <>
          <path d="M4 6h16" fill="none" stroke="var(--airmail-white)" strokeWidth="7" strokeLinecap="round" />
          <path d="M4 6h16" fill="none" stroke="var(--airmail-red)" strokeWidth="7" strokeDasharray="3 9" />
          <path d="M4 6h16" fill="none" stroke="var(--airmail-blue)" strokeWidth="7" strokeDasharray="3 9" strokeDashoffset="-6" />
        </>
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
