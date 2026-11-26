/**
 * Turns a guide's tourist-tax sentence into a rule the cost estimate can
 * apply. The sentences follow a few patterns (see docs/KB.md):
 *
 *   "No overnight tourist tax ..."                      -> none
 *   "12.5% of the room price ..."                       -> percent_of_room
 *   "5% of the accommodation cost ..., capped at 5 consecutive nights"
 *                                                       -> percent_capped
 *   "Per person per night: hostels EUR 4, 3-star EUR 6 ... up to 7 consecutive nights"
 *   "EUR 4 per person per night", "about EUR 6 per night in hostels"
 *                                                       -> per_person_night
 *   "GBP 2 per night per occupied room or apartment"    -> per_room_night
 */
import type { TouristTaxRule } from "../../packages/kb-schema/src/index.ts";

export type ParsedTax = { kind: "none" } | { kind: "rule"; rule: TouristTaxRule; currency: string | null } | { kind: "unparsed" };

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const CUR = String.raw`([A-Z]{3})`;

/** Labels a guide uses for kinds of stay, and the key each maps to. */
const LABELS: [RegExp, string][] = [
  [/hostels?/, "hostel"],
  [/([1-5])-star(?: hotels?)?/, "hotel_$1"],
  [/luxury hotels?/, "hotel_5"],
  [/(?:short-term|tourist|holiday|unclassified) (?:rentals?|apartments?|lets?)/, "rental"],
  [/campsites?|camping/, "campsite"],
  [/hotels?/, "hotel"],
];
const LABEL = String.raw`(?:hostels?|[1-5]-star(?: hotels?)?|luxury hotels?|(?:short-term|tourist|holiday|unclassified) (?:rentals?|apartments?|lets?)|campsites?|camping|hotels?)`;

function keyFor(label: string): string | null {
  for (const [pattern, key] of LABELS) {
    const m = label.match(new RegExp(`^${pattern.source}$`));
    if (m) return key.replace("$1", m[1] ?? "");
  }
  return null;
}

function maxNights(text: string): number | undefined {
  const m =
    text.match(/(?:capped at|up to|for up to|maximum of|first)\s+(\d+)\s+(?:consecutive\s+)?nights/i) ??
    text.match(/(\d+)\s+consecutive nights/i);
  return m ? Number(m[1]) : undefined;
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "from 25 January 2027", "since 1 April 2026", "starting 24 July 2026" -> "2027-01-25". */
export function startDate(text: string): string | undefined {
  for (const m of text.matchAll(/\b(?:from|since|starting|starts on|as of)\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/gi)) {
    // "The legal maximum rises to PLN 5 from 1 January 2027" is a change, not the start of this tax.
    const sentence = text.slice(0, m.index).split(/[.;]/).pop() ?? "";
    if (/\b(?:maximum|cap|ceiling|ris(?:es|ing|e)|increas\w*|doubl\w*|goes up|going up)\b/i.test(sentence)) continue;
    const month = MONTH_NAMES.indexOf(m[2].toLowerCase());
    if (month < 0) continue;
    return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return undefined;
}

/**
 * Announced rises: "rises to 8% on 1 July 2027", "doubles to EUR 2 per night on 1 January 2027",
 * "rising to 16% in 2027". Only "on <date>" or "in <year>" count; "from <date>" is a start date,
 * and a sentence about a legal maximum is not the city's own rate.
 */
export function rateChanges(text: string): { from: string; amount?: number; percent?: number }[] {
  const out: { from: string; amount?: number; percent?: number }[] = [];
  const re = new RegExp(
    String.raw`(?:rises?|rising|doubles?|doubling|increases?|increasing|goes up|going up|returns?|returning)\s+to\s+(?:(?:[A-Z]{3})\s+(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)%)(?:\s+(?:per|a)\s+(?:person\s+)?(?:per\s+)?night)?(?:\s+\([^)]*\))?\s+(?:on\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})|in\s+(\d{4}))`,
    "gi",
  );
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index).toLowerCase();
    if (/maximum|cap|ceiling|levy/.test(before)) continue;
    let from: string;
    if (m[6]) from = `${m[6]}-01-01`;
    else {
      const month = MONTH_NAMES.indexOf(m[4].toLowerCase());
      if (month < 0) continue;
      from = `${m[5]}-${String(month + 1).padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    }
    out.push(m[1] !== undefined ? { from, amount: Number(m[1]) } : { from, percent: Number(m[2]) });
  }
  return out;
}

export function parseTouristTax(summary: string): ParsedTax {
  const parsed = parseRule(summary);
  if (parsed.kind !== "rule") return parsed;
  const starts = startDate(summary);
  if (starts) parsed.rule = { ...parsed.rule, starts_on: starts };
  const isPercent = parsed.rule.type === "percent_of_room" || parsed.rule.type === "percent_capped";
  const changes = rateChanges(summary.replace(/\s+/g, " ")).filter((c) => (isPercent ? c.percent !== undefined : c.amount !== undefined));
  if (changes.length) parsed.rule = { ...parsed.rule, changes };
  return parsed;
}

function parseRule(summary: string): ParsedTax {
  const text = summary.replace(/\s+/g, " ").trim();
  if (/^no (?:overnight |city |local )?(?:tourist|visitor|accommodation|city) (?:tax|levy)/i.test(text) || /^none\b/i.test(text)) return { kind: "none" };

  const nights = maxNights(text);
  const perPerson = /per person|per night/i.test(text.split(/[.;]/)[0]) && !/^\s*(?:city tax: )?\d+(?:\.\d+)?%/i.test(text);

  // A percentage of the room price, unless the sentence leads with per-night amounts.
  const pct = text.match(new RegExp(`${NUM}% of the (?:net |nightly )?(?:room|accommodation|nightly)`, "i"));
  const leadsWithAmounts = new RegExp(`^[^%]*?${CUR} ${NUM}`).test(text) && perPerson;
  if (pct && !leadsWithAmounts) {
    const percent = Number(pct[1]);
    const capM = text.match(new RegExp(`capped at ${CUR} ${NUM}`, "i"));
    if (nights !== undefined || capM) {
      return {
        kind: "rule",
        currency: capM?.[1] ?? null,
        rule: { type: "percent_capped", percent, ...(capM ? { cap: Number(capM[2]) } : {}), ...(nights ? { max_nights: nights } : {}) },
      };
    }
    return { kind: "rule", currency: null, rule: { type: "percent_of_room", percent } };
  }

  // A flat charge per room or unit: "GBP 1 per night per room", "GBP 2 per room per night".
  const perRoom =
    text.match(new RegExp(`^[^.;]*?${CUR} ${NUM} per (?:night per (?:occupied )?(?:room|unit)|(?:occupied )?(?:room|unit) per night)`, "i"));
  if (perRoom) {
    return { kind: "rule", currency: perRoom[1], rule: { type: "per_room_night", amount: Number(perRoom[2]), ...(nights ? { max_nights: nights } : {}) } };
  }

  // Per person per night, with rates by kind of stay where the sentence gives them.
  const rates: Record<string, number> = {};
  let currency: string | null = null;
  const put = (label: string, value: number, cur: string) => {
    const key = keyFor(label.trim().toLowerCase());
    if (key && rates[key] === undefined) rates[key] = value;
    currency ??= cur;
  };
  // "hostels and 1-star EUR 2.60", "hotels about EUR 4-10" (a range takes its low end).
  const forward = new RegExp(`(${LABEL}(?:(?:,| and) ${LABEL})*) (?:about |around |from )?${CUR} ${NUM}(?:-${NUM})?`, "gi");
  for (const m of text.matchAll(forward)) {
    for (const label of m[1].split(/,| and /)) put(label, Number(m[3]), m[2]);
  }
  // "EUR 6 per night in hostels", "EUR 8.40 in 4-star hotels".
  const reverse = new RegExp(`${CUR} ${NUM}(?: per (?:person per )?night)? in (${LABEL})`, "gi");
  for (const m of text.matchAll(reverse)) put(m[3], Number(m[2]), m[1]);

  const flat = text.match(new RegExp(`${CUR} ${NUM} per person per night`, "i")) ?? text.match(new RegExp(`${CUR} ${NUM} (?:a|per) night`, "i"));
  if (flat) currency ??= flat[1];

  const keys = Object.keys(rates);
  if (keys.length === 0 && !flat) return { kind: "unparsed" };

  // "Per room per night (not per person): 1-star EUR 2, 3-star EUR 5 ..." is a grid charged by the room.
  if (/^per (?:occupied )?(?:room|unit) per night/i.test(text) && keys.length) {
    return {
      kind: "rule",
      currency,
      rule: { type: "per_room_night", amount: rates.hostel ?? Math.min(...Object.values(rates)), ...(nights ? { max_nights: nights } : {}), by_accommodation_type: rates },
    };
  }

  // The base rate is what a student most likely pays: a hostel, else the lowest listed.
  const amount = flat && keys.length === 0 ? Number(flat[2]) : (rates.hostel ?? Math.min(...Object.values(rates)));
  return {
    kind: "rule",
    currency,
    rule: {
      type: "per_person_night",
      amount,
      ...(nights ? { max_nights: nights } : {}),
      ...(keys.length ? { by_accommodation_type: rates } : {}),
    },
  };
}
