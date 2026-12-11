// Nightly fare refresh (Supabase Edge Function, Deno).
//
// For every weekend a planner has looked at lately (the `fare_queue` view
// over `fare_watch`), asks the Travelpayouts Data API for the cheapest round
// trip on exactly those dates, and stores it in `fare_cache`. This is the only
// place the project talks to a fares API: the app reads `fare_cache` through
// its own server, so prices are always "seen recently", never live.
//
// Why exact dates: the API's cache is built from people's recent searches.
// Its calendar endpoint keeps one cheapest trip per departure day, of any
// length (a test on Dec 11, 2026 gave 2- to 15-night trips for London-Rome),
// and ignores `trip_duration`. Asking for a weekend's exact dates gave 30
// fares for a weekend five weeks out. Weekends three months out had none from
// either endpoint, so the queue only holds the next 10 weeks.
//
// Endpoints (https://support.travelpayouts.com/hc/en-us/articles/203956163):
//   GET https://api.travelpayouts.com/aviasales/v3/prices_for_dates
//       ?origin=LON&destination=ROM&departure_at=2027-01-15&return_at=2027-01-18
//       &currency=eur&sorting=price&limit=1&one_way=false
//     The cheapest fare for that weekend.
//   GET https://api.travelpayouts.com/v1/prices/calendar
//       ?origin=LON&destination=ROM&depart_date=2027-01&return_date=2027-01
//       &calendar_type=departure_date&currency=EUR
//     Once per route and month: other days' fares, for "leaving a day
//     earlier is cheaper". The app ignores trips of the wrong length.
//   Token goes in the X-Access-Token header.
//
// Sized to the limits:
//   - Supabase free plan: a function may run 150 s of wall-clock time
//     (https://supabase.com/docs/guides/functions/limits). Each call stops
//     taking new weekends after BUDGET_MS and reports how many are left; the
//     GitHub workflow calls again until none are.
//   - Travelpayouts: 300 requests a minute (the X-Rate-Limit header said so).
//     WORKERS requests at a time, each followed by PAUSE_MS, stays near 4 a
//     second, and a 429 ends the call early.
//
// Secrets (set with `supabase secrets set`): TRAVELPAYOUTS_TOKEN, CRON_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.

import { createClient } from "jsr:@supabase/supabase-js@2";

interface Weekend {
  origin: string;
  destination: string;
  depart_date: string;
  return_date: string;
}

interface Fare {
  price: number;
  departure_at: string;
  return_at: string;
}

const EXACT = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates";
const CALENDAR = "https://api.travelpayouts.com/v1/prices/calendar";
/** Stop taking new weekends after this long, well inside the 150 s limit. */
const BUDGET_MS = 110_000;
const WORKERS = 3;
const PAUSE_MS = 500;
/** Weekends read from the queue per call; more than one call can get through. */
const BATCH = 1000;
/** A fare not seen again for this long is dropped, rather than shown with an old date. */
const KEEP_DAYS = 7;

class RateLimited extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  const began = Date.now();
  // Only the scheduler may trigger a refresh.
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Not allowed", { status: 401 });
  }
  const token = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  if (!token) return new Response("TRAVELPAYOUTS_TOKEN is not set", { status: 500 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // Nearest weekends first: those are the ones about to be booked.
  const { data, error } = await db
    .from("fare_queue")
    .select("origin,destination,depart_date,return_date")
    .order("depart_date", { ascending: true })
    .order("refreshed_at", { ascending: true, nullsFirst: true })
    .limit(BATCH);
  if (error) return new Response(`Could not read the queue: ${error.message}`, { status: 500 });
  const queue = (data ?? []) as Weekend[];

  let requests = 0;
  let stored = 0;
  let done = 0;
  let found = 0;
  let limited = false;
  const failures: string[] = [];
  const calendarsAsked = new Set<string>();

  async function ask(url: URL): Promise<unknown> {
    requests++;
    const res = await fetch(url, { headers: { "X-Access-Token": token! } });
    if (res.status === 429) throw new RateLimited("rate limited");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { success?: boolean; data?: unknown };
    if (body.success === false) throw new Error("API reported failure");
    await sleep(PAUSE_MS);
    return body.data;
  }

  async function store(origin: string, destination: string, fares: Fare[]): Promise<number> {
    const fetchedAt = new Date().toISOString();
    // One row per departure and return day: the cheapest.
    const byTrip = new Map<string, Fare>();
    for (const f of fares) {
      if (!f.departure_at || !f.return_at || !(f.price > 0)) continue;
      const k = `${f.departure_at.slice(0, 10)}|${f.return_at.slice(0, 10)}`;
      const prev = byTrip.get(k);
      if (!prev || f.price < prev.price) byTrip.set(k, f);
    }
    const rows = [...byTrip.values()].map((f) => ({
      origin,
      destination,
      depart_date: f.departure_at.slice(0, 10),
      return_date: f.return_at.slice(0, 10),
      price: f.price,
      currency: "EUR",
      fetched_at: fetchedAt,
    }));
    if (rows.length) {
      const { error: writeError } = await db.from("fare_cache").upsert(rows);
      if (writeError) throw new Error(writeError.message);
      stored += rows.length;
    }
    return rows.length;
  }

  async function weekend(w: Weekend): Promise<void> {
    const url = new URL(EXACT);
    for (const [k, v] of Object.entries({
      origin: w.origin,
      destination: w.destination,
      departure_at: w.depart_date,
      return_at: w.return_date,
      currency: "eur",
      sorting: "price",
      limit: "1",
      one_way: "false",
    })) {
      url.searchParams.set(k, v);
    }
    const fares = ((await ask(url)) ?? []) as Fare[];
    if ((await store(w.origin, w.destination, fares)) > 0) found++;
  }

  async function calendar(w: Weekend): Promise<void> {
    const month = w.depart_date.slice(0, 7);
    const key = `${w.origin}|${w.destination}|${month}`;
    if (calendarsAsked.has(key)) return;
    calendarsAsked.add(key);
    const url = new URL(CALENDAR);
    for (const [k, v] of Object.entries({
      origin: w.origin,
      destination: w.destination,
      depart_date: month,
      return_date: month,
      calendar_type: "departure_date",
      currency: "EUR",
    })) {
      url.searchParams.set(k, v);
    }
    const days = ((await ask(url)) ?? {}) as Record<string, Fare>;
    await store(w.origin, w.destination, Object.values(days));
  }

  /** Each worker takes the next weekend until time or weekends run out. */
  async function worker(): Promise<void> {
    while (!limited && Date.now() - began < BUDGET_MS) {
      const w = queue.shift();
      if (!w) return;
      for (const step of [weekend, calendar]) {
        try {
          await step(w);
        } catch (e) {
          if (e instanceof RateLimited) {
            limited = true;
            queue.unshift(w);
            return;
          }
          failures.push(`${w.origin}-${w.destination} ${w.depart_date}: ${step.name}: ${(e as Error).message}`);
        }
      }
      // Marked done even if a lookup failed: it is tried again next time, not in a loop tonight.
      await db
        .from("fare_watch")
        .update({ refreshed_at: new Date().toISOString() })
        .eq("origin", w.origin)
        .eq("destination", w.destination)
        .eq("depart_date", w.depart_date)
        .eq("return_date", w.return_date);
      done++;
    }
  }

  await Promise.all(Array.from({ length: WORKERS }, worker));

  // Fares for days that have passed, or not seen again in a week, are no use to anyone.
  const today = new Date().toISOString().slice(0, 10);
  await db.from("fare_cache").delete().lt("depart_date", today);
  await db
    .from("fare_cache")
    .delete()
    .lt("fetched_at", new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());

  const { count } = await db.from("fare_queue").select("*", { count: "exact", head: true });
  return Response.json({
    weekends: done,
    withFare: found,
    requests,
    stored,
    remaining: count ?? 0,
    rateLimited: limited,
    seconds: Math.round((Date.now() - began) / 1000),
    failures: failures.slice(0, 20),
  });
});
