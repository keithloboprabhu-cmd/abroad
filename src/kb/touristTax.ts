/**
 * Applies a parsed tourist-tax rule (kb_tourist_tax_rules) to a stay.
 * Everything is in the city's own currency.
 */
import type { TouristTaxRule } from "@kb/schema";

export interface Stay {
  nights: number;
  people?: number;
  /** Price of one person's bed or share of the room per night, before tax. */
  nightlyRate: number;
  /** "hostel", "hotel_3", "rental", ... Matches keys in `by_accommodation_type`. */
  accommodationType?: string;
  /** Rooms or units booked, for a per-room charge. Defaults to one shared by everyone. */
  rooms?: number;
  /** First night, as YYYY-MM-DD. A tax not yet in force on that day is not charged. */
  date?: string;
}

type PerNightRule = Extract<TouristTaxRule, { type: "per_person_night" | "per_room_night" }>;

/** The rate for this kind of stay, or the base amount when it has none of its own. */
function rateFor(rule: PerNightRule, accommodationType?: string): number {
  const own = accommodationType ? rule.by_accommodation_type?.[accommodationType] : undefined;
  return own ?? rule.amount;
}

/** The rule as it stands on `date`, with any announced change from on or before that day applied. */
export function inForceOn(rule: TouristTaxRule, date?: string): TouristTaxRule {
  if (!date || !rule.changes?.length) return rule;
  const change = rule.changes.filter((c) => c.from <= date).sort((a, b) => a.from.localeCompare(b.from)).pop();
  if (!change) return rule;
  if ("percent" in rule && change.percent !== undefined) return { ...rule, percent: change.percent };
  if ("amount" in rule && change.amount !== undefined) {
    // A new flat rate replaces the whole grid: the guide gives one figure, not one per kind of stay.
    const { by_accommodation_type: _grid, ...rest } = rule;
    return { ...rest, amount: change.amount } as TouristTaxRule;
  }
  return rule;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Total tourist tax for the stay. */
export function touristTax(rule: TouristTaxRule | null | undefined, stay: Stay): number {
  if (!rule || stay.nights <= 0) return 0;
  if (rule.starts_on && stay.date && stay.date < rule.starts_on) return 0;
  rule = inForceOn(rule, stay.date);
  const people = stay.people ?? 1;
  const nights = Math.min(stay.nights, rule.max_nights ?? stay.nights);

  if (rule.type === "per_person_night") {
    const rate = rateFor(rule, stay.accommodationType);
    return round2(rate * nights * people);
  }
  if (rule.type === "per_room_night") return round2(rateFor(rule, stay.accommodationType) * nights * (stay.rooms ?? 1));
  const perNight = (stay.nightlyRate * rule.percent) / 100;
  const capped = rule.type === "percent_capped" && rule.cap !== undefined ? Math.min(perNight, rule.cap) : perNight;
  return round2(capped * nights * people);
}

/** "12.5% of the room price", "€4 a night, for up to 7 nights". */
export function describeTax(rule: TouristTaxRule, currencySymbol: string, accommodationType?: string): string {
  const limit = rule.max_nights ? `, for up to ${rule.max_nights} nights` : "";
  if (rule.type === "per_person_night") {
    const rate = rateFor(rule, accommodationType);
    return `${currencySymbol}${rate.toFixed(2).replace(/\.00$/, "")} a person a night${limit}`;
  }
  if (rule.type === "per_room_night") return `${currencySymbol}${rateFor(rule, accommodationType).toFixed(2).replace(/\.00$/, "")} a room a night${limit}`;
  const cap = rule.type === "percent_capped" && rule.cap !== undefined ? `, at most ${currencySymbol}${rule.cap} a night` : "";
  return `${rule.percent}% of the room price${cap}${limit}`;
}
