// Nightly fare refresh (Supabase Edge Function, Deno).
//
// For every route a planner has looked at lately (the `fare_queue` view over
// `fare_watch`), asks the Travelpayouts Data API for the cheapest cached round
// trip per departure day and stores it in `fare_cache`. This is the only place
// the project talks to a fares API: the app reads `fare_cache` through its own
// server, so prices are always "seen recently", never live.
//
// Endpoint used (documented at https://travelpayouts.github.io/slate/):
//   GET https://api.travelpayouts.com/v1/prices/calendar
//       ?origin=LON&destination=ROM&depart_date=2027-03&return_date=2027-03
//       &calendar_type=departure_date&currency=EUR
//   Token goes in the X-Access-Token header. `data` is keyed by departure day.
//
// Sized to the limits:
//   - Supabase free plan: a function may run 150 s of wall-clock time
//     (https://supabase.com/docs/guides/functions/limits). Each call stops
//     taking new routes after BUDGET_MS and reports how many are left; the
//     GitHub workflow calls again until none are.
//   - Travelpayouts: 300 requests a minute for this endpoint
//     (https://support.travelpayouts.com/hc/en-us/articles/4402565416594).
//     WORKERS requests at a time, each followed by PAUSE_MS, stays near 4 a
//     second, and a 429 ends the call early.
//
// Secrets (set with `supabase secrets set`): TRAVELPAYOUTS_TOKEN, CRON_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
//
// NOT YET RUN AGAINST THE LIVE API: it needs a Travelpayouts token and a
// Supabase project. The request and response shapes follow the docs above.

import { createClient } from "jsr:@supabase/supabase-js@2";

interface Route {
  origin: string;
  destination: string;
  from_date: string;
  to_date: string;
}

interface CalendarEntry {
  price: number;
  departure_at: string;
  return_at: string;
}

const API = "https://api.travelpayouts.com/v1/prices/calendar";
/** Stop taking new routes after this long, well inside the 150 s limit. */
const BUDGET_MS = 110_000;
const WORKERS = 3;
const PAUSE_MS = 500;
/** Routes read from the queue per call; more than one call can get through. */
const BATCH = 400;

class RateLimited extends Error {}

/** "2027-01", "2027-02", ... covering both dates, never starting in the past. */
function monthsBetween(from: string, to: string): string[] {
  const today = new Date().toISOString().slice(0, 7);
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  const end = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    if (key > end) break;
    if (key >= today) out.push(key);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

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
  const { data, error } = await db
    .from("fare_queue")
    .select("origin,destination,from_date,to_date")
    .order("refreshed_at", { ascending: true, nullsFirst: true })
    .order("last_wanted", { ascending: false })
    .limit(BATCH);
  if (error) return new Response(`Could not read the queue: ${error.message}`, { status: 500 });
  const queue = (data ?? []) as Route[];

  let requests = 0;
  let stored = 0;
  let done = 0;
  let limited = false;
  const failures: string[] = [];

  /** Fetches one month of one route and stores what comes back. */
  async function fetchMonth(route: Route, month: string): Promise<void> {
    const url = new URL(API);
    url.searchParams.set("origin", route.origin);
    url.searchParams.set("destination", route.destination);
    url.searchParams.set("depart_date", month);
    url.searchParams.set("return_date", month);
    url.searchParams.set("calendar_type", "departure_date");
    url.searchParams.set("currency", "EUR");
    requests++;
    const res = await fetch(url, { headers: { "X-Access-Token": token! } });
    if (res.status === 429) throw new RateLimited("rate limited");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { success: boolean; data: Record<string, CalendarEntry> | null };
    if (!body.success || !body.data) throw new Error("API reported failure");
    const fetchedAt = new Date().toISOString();
    const rows = Object.values(body.data)
      .filter((e) => e.departure_at && e.return_at && e.price > 0)
      .map((e) => ({
        origin: route.origin,
        destination: route.destination,
        depart_date: e.departure_at.slice(0, 10),
        return_date: e.return_at.slice(0, 10),
        price: e.price,
        currency: "EUR",
        fetched_at: fetchedAt,
      }));
    if (rows.length) {
      const { error: writeError } = await db.from("fare_cache").upsert(rows);
      if (writeError) throw new Error(writeError.message);
      stored += rows.length;
    }
  }

  /** Each worker takes the next route until time or routes run out. */
  async function worker(): Promise<void> {
    while (!limited && Date.now() - began < BUDGET_MS) {
      const route = queue.shift();
      if (!route) return;
      for (const month of monthsBetween(route.from_date, route.to_date)) {
        try {
          await fetchMonth(route, month);
        } catch (e) {
          if (e instanceof RateLimited) {
            limited = true;
            return;
          }
          failures.push(`${route.origin}-${route.destination} ${month}: ${(e as Error).message}`);
        }
        await sleep(PAUSE_MS);
      }
      // Marked done even if a month failed: it is tried again tomorrow night, not in a loop tonight.
      await db.from("fare_watch").update({ refreshed_at: new Date().toISOString() }).eq("origin", route.origin).eq("destination", route.destination);
      done++;
    }
  }

  await Promise.all(Array.from({ length: WORKERS }, worker));

  // Fares for days that have passed are no use to anyone.
  await db.from("fare_cache").delete().lt("depart_date", new Date().toISOString().slice(0, 10));

  const { count } = await db.from("fare_queue").select("*", { count: "exact", head: true });
  return Response.json({
    refreshed: done,
    requests,
    stored,
    remaining: count ?? 0,
    rateLimited: limited,
    seconds: Math.round((Date.now() - began) / 1000),
    failures: failures.slice(0, 20),
  });
});
