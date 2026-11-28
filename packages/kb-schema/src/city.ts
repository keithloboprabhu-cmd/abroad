/**
 * The full city record. Mirrors data/seed/cities-sample.json exactly: every
 * object is strict, so a misspelled or invented field fails validation.
 *
 * Fields that only some samples carry are optional. Three additions the build
 * prompt asks for sit beside the sample's own fields: `entry_us_citizens`,
 * `health_notes` and `travel_advisory`, for cities outside the EU and UK.
 */
import { z } from "zod";
import { Verification } from "./verification.ts";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const url = z.url({ protocol: /^https?$/ });
const text = z.string().min(1);
const iata = z.string().regex(/^[A-Z]{3}$/, "Use a three-letter IATA code");
const currency = z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency code");
const amount = z.number().nonnegative();

/**
 * The year a guide's "rules and fines" and "what's new" lists are written for.
 * Their keys carry it (`rules_and_fines_2026`). Each January
 * `npm run kb:rollover -- <year>` moves every guide to the new year, keeps the
 * old lists under `history`, and bumps this constant.
 */
export const KB_YEAR = 2026;
export const RULES_KEY = `rules_and_fines_${KB_YEAR}` as const;
export const NEWS_KEY = `whats_new_${KB_YEAR}` as const;

/** Last year's lists, kept when a guide rolls over to a new year. */
export const YearHistory = z.record(z.string().regex(/^\d{4}$/), z.strictObject({ rules_and_fines: z.array(z.string().min(1)), whats_new: z.array(z.string().min(1)) }));

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const MonthName = z.enum(MONTHS);
export type MonthName = z.infer<typeof MonthName>;

/** Where a volatile fact came from. `source` for one link, `sources` for several. */
const sourced = { verification: Verification, source: url.optional(), sources: z.array(url).min(1).optional() };

const range = z.tuple([amount, amount]).refine(([lo, hi]) => hi >= lo, "The range must run low to high");

export const AirportTransfer = z.strictObject({
  from_iata: iata,
  /** "tube", "bus + train", "taxi", ... */
  mode: text,
  route: text,
  to: text.nullable(),
  minutes: z.number().int().positive().nullable(),
  /** Null when no cited source states a price. */
  price: amount.nullable(),
  currency,
  notes: z.string(),
  ...sourced,
});

export const Ticket = z.strictObject({
  name: text,
  price: amount.nullable(),
  currency,
  notes: z.string().optional(),
  ...sourced,
});

export const Attraction = z.strictObject({
  name: text,
  category: z.enum(["museum", "landmark", "food", "outdoors", "viewpoint", "culture", "neighborhood", "unique", "sports", "experience", "history"]),
  why: text,
  /** Price and free days in words; non-EU pricing where it differs. */
  price_note: text,
  booking: z.enum(["none", "recommended", "required"]),
  student_tip: text.optional(),
  verification: Verification.optional(),
  source: url.optional(),
  sources: z.array(url).min(1).optional(),
});

export const TouristTax = z.strictObject({
  /** Written so parseTouristTax can turn it into a rule. */
  summary: text,
  ...sourced,
});

export const TravelAdvisory = z.strictObject({
  /** US State Department level, 1 to 4. */
  level: z.number().int().min(1).max(4),
  checked_on: isoDate,
  url,
});

export const CityRecord = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: text,
  country_code: z.string().regex(/^[A-Z]{2}$/),
  region: text,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  timezone: text,
  currency,
  languages: z.array(text).min(1),
  tagline: text,

  study_abroad: z.strictObject({
    hub_level: z.enum(["major", "moderate", "minor"]),
    host_institutions: z.array(text),
    note: text,
  }),

  getting_there: z.strictObject({
    airports: z.array(z.strictObject({ iata, name: text, km_to_center: z.number().nonnegative() })).min(1),
    main_rail_stations: z.array(text),
    intercity_bus: z.string(),
  }),
  airport_to_center: z.array(AirportTransfer).min(1),

  getting_around: z.strictObject({
    /** 1 (car needed) to 5 (walk everywhere). */
    walkability: z.number().int().min(1).max(5),
    transit_summary: text,
    tickets: z.array(Ticket),
    passes: z.array(text),
    pay_contactless: z.boolean(),
    apps: z.array(text),
    rideshare: z.array(text),
    bikes_scooters: z.string(),
    night_transport: text,
  }),

  neighborhoods: z.array(z.strictObject({ name: text, vibe: text, stay_here_if: text })).min(3),
  top_attractions: z.array(Attraction).min(8).max(12),
  free_and_cheap: z.array(text).min(3),
  student_discounts: z.array(text).min(1),
  hidden_gems: z.array(text).min(3),
  day_trips: z.array(z.strictObject({ name: text, minutes: z.number().int().positive(), mode: text, why: text })).min(2),
  /** KB city ids or destination-stub ids. */
  weekend_trips_from_here: z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)).min(3),

  food_drink: z.strictObject({
    must_try: z.array(text).min(3),
    cheap_eats: z.array(text).min(2),
    coffee: z.array(text),
    markets: z.array(text),
    typical_prices: z.strictObject({
      coffee: amount,
      beer: amount.optional(),
      pint: amount.optional(),
      cheap_meal: amount,
      sit_down_meal: amount,
      currency,
      ...sourced,
    }),
  }),

  nightlife: z.strictObject({
    areas: z.array(z.strictObject({ name: text, vibe: text })).min(1),
    /** Long-established places only, each confirmed open. */
    venues: z.array(z.strictObject({ name: text, type: text, note: text })).max(6),
    venues_note: text,
    typical_hours: text,
    dress_code_note: text,
    student_nights: text,
  }),

  /** Legal status and rules only. */
  cannabis: z.strictObject({ status: text, summary: text, ...sourced }),
  alcohol_rules: z.strictObject({ drinking_age: text, public_drinking: text, ...sourced }),

  events_by_month: z.partialRecord(MonthName, z.array(text).min(1)),
  events_verification: text,
  events_sources: z.array(url).optional(),

  seasonality: z.strictObject({
    best_months: z.array(MonthName).min(1),
    shoulder: z.array(MonthName),
    /** `month` is a month, a span ("Jul-Aug") or a date ("27 April"). */
    avoid_or_caution: z.array(z.strictObject({ month: text, why: text })),
    weather_summary: text,
  }),

  costs: z.strictObject({
    /** Low and high, per night, in `currency`. */
    hostel_bed: range,
    budget_hotel: range,
    mid_hotel: range,
    /** A student's day all in: a hostel bed, food, local transport and one paid sight. */
    daily_budget: amount,
    currency,
    ...sourced,
    tourist_tax: TouristTax,
  }),

  safety: z.strictObject({
    overall: text,
    pickpocket_hotspots: z.array(text),
    scams: z.array(text),
    areas_caution_night: z.array(text),
    emergency: text,
    ...sourced,
  }),

  practical: z.strictObject({
    tipping: text,
    cash_vs_card: text,
    tap_water: text,
    plug: text,
    sim_esim: text.optional(),
    closures: text,
    lgbtq: text,
    accessibility: text,
  }),

  etiquette: z.array(text).min(1),
  [RULES_KEY]: z.array(text).min(1),
  [NEWS_KEY]: z.array(text),
  history: YearHistory.optional(),

  optimizer: z.strictObject({
    min_stay_days: z.number().int().min(1).max(7),
    ideal_stay_days: z.number().int().min(1).max(10),
    trip_tags: z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)).min(2),
    /** 1 (cheapest) to 5. */
    budget_tier: z.number().int().min(1).max(5),
    daytrip_hub: z.boolean(),
    crowd_peaks: z.array(MonthName),
    notes: text,
  }),

  sources: z.array(z.strictObject({ label: text, url, accessed: isoDate })).min(1),
  meta: z.strictObject({
    last_researched: isoDate,
    verify_before_launch: z.array(text),
  }),

  // Cities outside the EU and UK.
  entry_us_citizens: z.strictObject({ summary: text, cost: text.optional(), ...sourced }).optional(),
  health_notes: text.optional(),
  travel_advisory: TravelAdvisory.optional(),
});
export type CityRecord = z.infer<typeof CityRecord>;
export type AirportTransfer = z.infer<typeof AirportTransfer>;
export type Attraction = z.infer<typeof Attraction>;

/** Country rules: one entry of data/countries.json. Extra string notes are allowed. */
export const CountryRecord = z.looseObject({
  code: z.string().regex(/^[A-Z]{2}$/),
  name: text,
  schengen: z.boolean(),
  eu: z.boolean(),
  /** Starts with the three-letter code; a note may follow, as in "CZK (Czech koruna)". */
  currency: z.string().regex(/^[A-Z]{3}\b/),
  languages: z.array(text).min(1),
  entry_us_citizens: z.strictObject({ summary: text, cost: text.optional(), ...sourced }),
  drinking_age: text,
  cannabis: z.strictObject({ status: text, summary: text, ...sourced }),
  emergency: z.looseObject({ general: text }),
  plugs: text,
  tipping: text,
  tap_water: text,
  payments: text,
  rideshare_apps: z.array(text),
  /** Outside the EU and UK. */
  health_notes: text.optional(),
  travel_advisory: TravelAdvisory.optional(),
  verification: Verification,
});
export type CountryRecord = z.infer<typeof CountryRecord>;

const SchengenNote = z.strictObject({ status: text, verification: Verification, sources: z.array(url).min(1) });

export const CountriesFile = z.strictObject({
  meta: z.looseObject({ last_researched: isoDate }),
  schengen_area: z.strictObject({ rule_90_180: text, ees: SchengenNote, etias: SchengenNote }),
  countries: z.array(CountryRecord).min(1),
  global_student_travel_2026: z.array(z.strictObject({ topic: text, fact: text, verification: Verification, sources: z.array(url).min(1) })),
});
export type CountriesFile = z.infer<typeof CountriesFile>;
