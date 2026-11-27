/**
 * Shared shapes for the city knowledge base (KB).
 *
 * This file holds the pieces every part of the KB agrees on: how a fact says
 * where it came from, a city's status, the parsed tourist-tax rule, and the
 * small index entry the app bundles for search, the globe and the optimizer.
 *
 * The full city and country records are in ./city.ts, which mirrors
 * data/seed/cities-sample.json.
 */
import { z } from "zod";

export { Verification } from "./verification.ts";

export const KbStatus = z.enum(["stub", "auto_researched", "verified", "needs_review"]);
export type KbStatus = z.infer<typeof KbStatus>;

export const KbOrigin = z.enum(["seed", "student_request"]);
export type KbOrigin = z.infer<typeof KbOrigin>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use a lower-case slug");
const month = z.number().int().min(1).max(12);

/** One entry in a city's source list, and one row of kb_sources. */
export const Source = z.object({
  id: z.string().min(1),
  url: z.url(),
  title: z.string().min(1),
  publisher: z.string().min(1),
  /** "CC BY-SA 4.0", "ODbL", "CC0", "CC BY 4.0", "proprietary-terms", ... */
  license: z.string().min(1),
  accessed: isoDate,
});
export type Source = z.infer<typeof Source>;

/** Where one field's value came from: an entry in kb_cities.field_sources. */
export const FieldSource = z.object({
  source_id: z.string().min(1),
  url: z.url(),
  accessed: isoDate,
  /** "manual", "pipeline:wikivoyage", "computed", ... */
  method: z.string().min(1),
});
export type FieldSource = z.infer<typeof FieldSource>;

const accommodationRates = z.record(z.string(), z.number().nonnegative());

/**
 * A city's tourist tax as a rule the cost estimate can apply.
 * Amounts are in the city's currency, per person per night unless noted.
 */
/** The day a tax comes into force, when the guide gives one. Stays before it pay nothing. */
const starts_on = isoDate.optional();
/** Rate changes already announced: from that day the amount or percent below applies instead. */
const changes = z
  .array(z.strictObject({ from: isoDate, amount: z.number().nonnegative().optional(), percent: z.number().positive().max(100).optional() }))
  .optional();

export const TouristTaxRule = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("per_person_night"),
    starts_on,
    changes,
    amount: z.number().nonnegative(),
    /** The tax stops after this many nights. */
    max_nights: z.number().int().positive().optional(),
    /** Rates by kind of stay ("hostel", "hotel_3", "rental"); `amount` is the fallback. */
    by_accommodation_type: accommodationRates.optional(),
  }),
  z.object({
    /** A flat charge per occupied room or unit, however many share it. */
    type: z.literal("per_room_night"),
    starts_on,
    changes,
    amount: z.number().nonnegative(),
    max_nights: z.number().int().positive().optional(),
    by_accommodation_type: accommodationRates.optional(),
  }),
  z.object({
    type: z.literal("percent_of_room"),
    starts_on,
    changes,
    /** Percent of the room price before tax, e.g. 12.5. */
    percent: z.number().positive().max(100),
    max_nights: z.number().int().positive().optional(),
  }),
  z.object({
    type: z.literal("percent_capped"),
    starts_on,
    changes,
    percent: z.number().positive().max(100),
    /** The most the tax can come to per person per night. */
    cap: z.number().positive().optional(),
    max_nights: z.number().int().positive().optional(),
  }),
]);
export type TouristTaxRule = z.infer<typeof TouristTaxRule>;

const twelve = <T extends z.ZodType>(item: T) => z.array(item).length(12);

/** Monthly climate, January first. From the Open-Meteo archive. */
export const Climate = z.object({
  high: twelve(z.number()),
  low: twelve(z.number()),
  rain_days: twelve(z.number().nonnegative()),
  sun_hours: twelve(z.number().nonnegative().nullable()),
});
export type Climate = z.infer<typeof Climate>;

/**
 * The slice of a KB city the app bundles: enough to search, draw the globe,
 * rank a wishlist and run the optimizer offline. Full guides load on demand.
 */
export const KbIndexEntry = z.object({
  id: slug,
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  country: z.string().min(1),
  country_code: z.string().regex(/^[A-Z]{2}$/),
  region: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  timezone: z.string().min(1),
  /** Commercial airports, nearest or most useful first. */
  airports: z.array(z.string().regex(/^[A-Z]{3}$/)),
  /** City code used by the fare cache. */
  fare_code: z.string().regex(/^[A-Z]{3}$/),
  status: KbStatus,
  /** 1 (cheapest) to 5. */
  budget_tier: z.number().int().min(1).max(5),
  min_stay_days: z.number().int().min(1).max(7),
  trip_tags: z.array(z.string()),
  best_months: z.array(month),
  /** Months to avoid or take care in. */
  avoid_months: z.array(month),
  /**
   * Where the optimizer hints above came from: "research" once a guide has
   * been written, "derived" while they are computed from climate and defaults.
   */
  hints: z.enum(["research", "derived"]),
  climate: Climate.nullable(),
  /** From the researched guide; absent while the city is a stub. */
  guide: z
    .object({
      tagline: z.string(),
      /** The city's own currency. */
      currency: z.string(),
      ideal_stay_days: z.number(),
      crowd_peaks: z.array(month),
      daytrip_hub: z.boolean(),
      /** A student's day all in, and a hostel bed (low, high), in `costs_currency`. */
      daily_budget: z.number(),
      hostel_bed: z.tuple([z.number(), z.number()]),
      costs_currency: z.string(),
      /** Null when the city has no overnight tax. In the city's currency. */
      tourist_tax: TouristTaxRule.nullable(),
      /** Set when the tax is fixed in another currency (Buenos Aires charges USD); otherwise `currency`. */
      tourist_tax_currency: z.string().optional(),
      /** The usual way in from the main airport (the first priced one listed), in the city's currency. */
      airport_transfer: z.number().nullable(),
      quality: z.number().int().min(0).max(100),
      last_researched: isoDate,
    })
    .optional(),
});
export type KbIndexEntry = z.infer<typeof KbIndexEntry>;

export const KbIndex = z.array(KbIndexEntry);

export * from "./city.ts";
