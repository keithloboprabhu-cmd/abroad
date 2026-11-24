import type { TripStatus } from "@/data/seed";

export const STATUS_LABEL: Record<TripStatus, string> = {
  idea: "Idea",
  planned: "Planned",
  booked: "Booked",
  done: "Done",
};

const ARC = "M3 16C5 6 15 6 17 16";
const STAR = "10,5.5 11.4,8.6 14.8,9 12.3,11.3 13,14.6 10,12.9 7,14.6 7.7,11.3 5.2,9 8.6,8.6";

/**
 * A tiny version of the trip's arc on the globe, so state never relies on
 * color alone: dashed = idea, solid = planned, airmail stripes = booked,
 * sticker = done.
 */
export function StatusGlyph({ status }: { status: TripStatus }) {
  return (
    <svg className="status-glyph" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      {status === "idea" && (
        <path d={ARC} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 4.6" />
      )}
      {status === "planned" && (
        <path d={ARC} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      )}
      {status === "booked" && (
        <>
          <path d={ARC} fill="none" stroke="var(--airmail-white)" strokeWidth="4.4" strokeLinecap="round" />
          <path d={ARC} fill="none" stroke="var(--airmail-red)" strokeWidth="4.4" strokeDasharray="3 9" />
          <path d={ARC} fill="none" stroke="var(--airmail-blue)" strokeWidth="4.4" strokeDasharray="3 9" strokeDashoffset="-6" />
        </>
      )}
      {status === "done" && (
        <>
          <circle cx="10" cy="10" r="8" fill="var(--airmail-white)" />
          <circle cx="10" cy="10" r="6" fill="var(--sunflower)" />
          <polygon points={STAR} fill="var(--board)" />
        </>
      )}
    </svg>
  );
}
