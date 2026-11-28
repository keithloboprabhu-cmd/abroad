/**
 * The itinerary as a calendar file (iCalendar, RFC 5545) to import into
 * Google, Apple or Outlook calendars. Times are written in UTC so every
 * calendar places them right without a time-zone table.
 */
import type { DaySchedule } from "./schedule";
import { localToUtc } from "./sun";
import type { City } from "./model";
import { clockOf } from "./openingHours";

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Escapes text and folds lines at 75 octets, as the format requires. */
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let chunk = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(chunk);
      chunk = "";
      size = 0;
    }
    chunk += ch;
    size += n;
  }
  out.push(chunk);
  return out.join("\r\n ");
}

interface Event {
  start: number;
  end: number;
  summary: string;
  description?: string;
  geo?: { lat: number; lon: number };
}

function eventsOf(day: DaySchedule): Event[] {
  const out: Event[] = [];
  let lastLeg: string | undefined;
  for (const b of day.blocks) {
    switch (b.kind) {
      case "travel":
        if (b.mode === "transfer") out.push({ start: b.start, end: b.end, summary: b.label ?? `To ${b.to}` });
        else lastLeg = `${b.end - b.start} min ${b.mode === "walk" ? "walk" : "by transit"} from the last stop (estimate).`;
        continue;
      case "visit":
        out.push({
          start: b.start,
          end: b.end,
          summary: b.place.name,
          description: [lastLeg, b.stop.at ? `Booked for ${clockOf(b.stop.at)}.` : null, b.note, b.place.why].filter(Boolean).join("\n"),
          geo: b.place,
        });
        break;
      case "meal":
        out.push({ start: b.start, end: b.end, summary: `${b.meal === "lunch" ? "Lunch" : "Dinner"} ${b.place ? `at ${b.place.name}` : `near ${b.near}`}`, geo: b.place ?? undefined });
        break;
      case "sunset":
        out.push({ start: b.start, end: b.end, summary: `Sunset from ${b.place.name}`, description: lastLeg, geo: b.place });
        break;
      case "daytrip":
        out.push({ start: b.start, end: b.end, summary: `Day trip: ${b.trip.name}`, description: [b.trip.why, `${b.trip.mode}, about ${b.trip.minutes} min each way.`].filter(Boolean).join("\n") });
        break;
      case "evening":
        out.push({ start: b.start, end: b.end, summary: `Evening out around ${b.place.name}`, geo: b.place });
        break;
      case "arrive":
      case "depart":
        out.push({ start: b.start, end: b.start + 15, summary: b.kind === "arrive" ? "Arrive" : b.label, description: b.assumed ? "Assumed time. Set yours in Abroad!" : undefined });
        break;
      default:
        continue;
    }
    lastLeg = undefined;
  }
  return out;
}

export function itineraryToIcs(schedule: DaySchedule[], city: City, tripId: string, now = new Date()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Abroad!//Trip itinerary//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${text(`${city.name} trip`)}`];
  for (const day of schedule) {
    eventsOf(day).forEach((e, i) => {
      lines.push(
        "BEGIN:VEVENT",
        `UID:${tripId}-d${day.day}-${i}@abroad.app`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART:${stamp(localToUtc(day.date, e.start, city.tz))}`,
        `DTEND:${stamp(localToUtc(day.date, Math.max(e.end, e.start + 5), city.tz))}`,
        `SUMMARY:${text(e.summary)}`,
      );
      if (e.description) lines.push(`DESCRIPTION:${text(e.description)}`);
      if (e.geo) lines.push(`GEO:${e.geo.lat.toFixed(5)};${e.geo.lon.toFixed(5)}`);
      lines.push("END:VEVENT");
    });
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
