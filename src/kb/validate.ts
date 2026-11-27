/**
 * Checks on a city record beyond its shape: sourcing, currency, location,
 * links to other cities, and whether the tourist tax can be parsed.
 */
import { CityRecord, type CountryRecord } from "../../packages/kb-schema/src/index.ts";
import { spanMonths, volatileFields } from "./record.ts";
import { parseTouristTax } from "./touristTaxParse.ts";

export interface Issue {
  level: "error" | "warning";
  path: string;
  message: string;
}

export interface ValidationContext {
  /** Country records by code. */
  countries: Record<string, CountryRecord>;
  /** Ids that weekend_trips_from_here may name: KB cities and destination stubs. */
  knownIds: Set<string>;
  /** [minLat, minLng, maxLat, maxLng] by country code. */
  bounds: Record<string, number[]>;
  /** The catalog's coordinates for this city, when it is a seed city. */
  catalog?: { lat: number; lng: number; timezone: string; country_code: string } | null;
}

function validTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Validates the shape, then runs the custom checks. `expectedId` is the file name. */
export function validateCity(raw: unknown, ctx: ValidationContext, expectedId?: string): { record: CityRecord | null; issues: Issue[] } {
  const parsed = CityRecord.safeParse(raw);
  if (!parsed.success) {
    return {
      record: null,
      issues: parsed.error.issues.map((i) => ({ level: "error", path: i.path.join("."), message: i.message })),
    };
  }
  const r = parsed.data;
  const issues: Issue[] = [];
  const error = (path: string, message: string) => issues.push({ level: "error", path, message });
  const warning = (path: string, message: string) => issues.push({ level: "warning", path, message });

  if (expectedId && r.id !== expectedId) error("id", `The id "${r.id}" does not match the file name "${expectedId}".`);

  // Country, currency and the extras for cities outside the EU and UK.
  const country = ctx.countries[r.country_code];
  if (!country) {
    error("country_code", `No country record for ${r.country_code}. Add it to data/countries.json first.`);
  } else {
    const code = country.currency.slice(0, 3);
    if (r.currency !== code) error("currency", `The city uses ${r.currency} but ${country.name} uses ${code}.`);
    const outside = !country.eu && country.code !== "GB";
    if (outside) {
      if (!r.travel_advisory && !country.travel_advisory) error("travel_advisory", "Outside the EU and UK: add a dated travel advisory to the city or its country.");
      if (!r.health_notes && !country.health_notes) error("health_notes", "Outside the EU and UK: add health notes to the city or its country.");
    }
  }
  // Lodging and daily costs may be quoted in euros for comparison (the Prague sample does).
  if (r.costs.currency !== r.currency && r.costs.currency !== "EUR") error("costs.currency", `Use ${r.currency} or EUR, not ${r.costs.currency}.`);
  const currencies: [string, string][] = [
    ["food_drink.typical_prices.currency", r.food_drink.typical_prices.currency],
    ...r.getting_around.tickets.map((t, i): [string, string] => [`getting_around.tickets[${i}].currency`, t.currency]),
    ...r.airport_to_center.map((t, i): [string, string] => [`airport_to_center[${i}].currency`, t.currency]),
  ];
  for (const [path, value] of currencies) if (value !== r.currency) error(path, `Priced in ${value}; the city's currency is ${r.currency}.`);

  // Location and time zone.
  if (!validTimeZone(r.timezone)) error("timezone", `"${r.timezone}" is not an IANA time zone.`);
  const box = ctx.bounds[r.country_code];
  if (box && (r.lat < box[0] || r.lat > box[2] || r.lng < box[1] || r.lng > box[3])) error("lat", `(${r.lat}, ${r.lng}) is outside ${r.country_code}.`);
  if (ctx.catalog) {
    if (ctx.catalog.country_code !== r.country_code) error("country_code", `The catalog has this city in ${ctx.catalog.country_code}.`);
    if (km(ctx.catalog, r) > 25) error("lat", "More than 25 km from the catalog's coordinates for this city.");
    if (validTimeZone(r.timezone) && ctx.catalog.timezone !== r.timezone) warning("timezone", `The catalog has ${ctx.catalog.timezone}.`);
  }

  // Sourcing: a verified or auto fact names its source, or hands off to a sourced
  // country rule. With neither it is an error when the record has no sources at
  // all, and a warning otherwise (four sample tickets are verified at record level).
  for (const f of volatileFields(r)) {
    const needs = f.verification === "verified" || f.verification === "auto";
    if (!needs || f.sources.length > 0) continue;
    const countryField = f.path === "cannabis" ? country?.cannabis : f.path === "entry_us_citizens" ? country?.entry_us_citizens : null;
    if (f.defersToCountry && countryField && (countryField.source || countryField.sources?.length)) continue;
    warning(f.path, `Marked ${f.verification} but names no source of its own. Add one, or mark it knowledge or estimate.`);
  }

  // Links to other places.
  r.weekend_trips_from_here.forEach((id, i) => {
    if (id === r.id) error(`weekend_trips_from_here[${i}]`, "A city cannot be its own weekend trip.");
    else if (!ctx.knownIds.has(id)) error(`weekend_trips_from_here[${i}]`, `"${id}" is not a KB city or a destination stub.`);
  });
  const airports = new Set(r.getting_there.airports.map((a) => a.iata));
  r.airport_to_center.forEach((t, i) => {
    if (!airports.has(t.from_iata)) error(`airport_to_center[${i}].from_iata`, `${t.from_iata} is not listed under getting_there.airports.`);
  });

  // Things the app parses.
  const tax = parseTouristTax(r.costs.tourist_tax.summary);
  if (tax.kind === "unparsed") error("costs.tourist_tax.summary", "Cannot be parsed into a rule. Follow the patterns in docs/KB.md.");
  // A few cities fix the tax in a hard currency (Buenos Aires: USD, converted on the day).
  if (tax.kind === "rule" && tax.currency && ![r.currency, "USD", "EUR"].includes(tax.currency))
    error("costs.tourist_tax.summary", `Tax is in ${tax.currency}; use the city's currency (${r.currency}), or USD or EUR if that is how it is set.`);
  r.seasonality.avoid_or_caution.forEach((a, i) => {
    if (spanMonths(a.month) === null) error(`seasonality.avoid_or_caution[${i}].month`, `"${a.month}" is not a month, a span like "Jul-Aug" or a date like "27 April".`);
  });
  if (r.optimizer.ideal_stay_days < r.optimizer.min_stay_days) error("optimizer.ideal_stay_days", "The ideal stay is shorter than the minimum stay.");

  // Venues come with the standing reminder that they change.
  if (r.nightlife.venues.length > 0 && !/verif|check|confirm/i.test(r.nightlife.venues_note)) warning("nightlife.venues_note", "Say that venues must be confirmed open.");
  const names = r.nightlife.venues.map((v) => v.name.toLowerCase());
  if (new Set(names).size !== names.length) error("nightlife.venues", "The same venue is listed twice.");

  if (r.meta.last_researched > new Date().toISOString().slice(0, 10)) error("meta.last_researched", "The research date is in the future.");
  for (const s of r.sources) if (s.accessed > new Date().toISOString().slice(0, 10)) error("sources", `${s.url} has an access date in the future.`);

  return { record: r, issues };
}
