// Nightly fare refresh (Supabase Edge Function, Deno).
//
// For every route some semester needs, asks the Travelpayouts Data API for the
// cheapest cached round trip per departure day and stores it in `fare_cache`.
// This is the only place the project talks to a fares API: the app itself only
// reads `fare_cache`, so prices are always "seen recently", never live.
//
// Endpoint used (documented at https://travelpayouts.github.io/slate/):
//   GET https://api.travelpayouts.com/v1/prices/calendar
//       ?origin=LON&destination=ROM&depart_date=2027-03&return_date=2027-03
//       &calendar_type=departure_date&currency=EUR
//   Token goes in the X-Access-Token header. `data` is keyed by departure day.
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
/** Stay well inside the API's limits: one request at a time, with a pause. */
const PAUSE_MS = 250;
const MAX_REQUESTS = 400;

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

Deno.serve(async (req) => {
  // Only the scheduler may trigger a refresh.
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Not allowed", { status: 401 });
  }
  const token = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  if (!token) return new Response("TRAVELPAYOUTS_TOKEN is not set", { status: 500 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: routes, error } = await db.from("fare_routes").select("*");
  if (error) return new Response(`Could not read routes: ${error.message}`, { status: 500 });

  let requests = 0;
  let stored = 0;
  const failures: string[] = [];

  for (const route of (routes ?? []) as Route[]) {
    for (const month of monthsBetween(route.from_date, route.to_date)) {
      if (requests >= MAX_REQUESTS) break;
      requests++;
      const url = new URL(API);
      url.searchParams.set("origin", route.origin);
      url.searchParams.set("destination", route.destination);
      url.searchParams.set("depart_date", month);
      url.searchParams.set("return_date", month);
      url.searchParams.set("calendar_type", "departure_date");
      url.searchParams.set("currency", "EUR");

      try {
        const res = await fetch(url, { headers: { "X-Access-Token": token } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { success: boolean; data: Record<string, CalendarEntry> | null };
        if (!body.success || !body.data) throw new Error("API reported failure");

        const rows = Object.values(body.data)
          .filter((e) => e.departure_at && e.return_at && e.price > 0)
          .map((e) => ({
            origin: route.origin,
            destination: route.destination,
            depart_date: e.departure_at.slice(0, 10),
            return_date: e.return_at.slice(0, 10),
            price: e.price,
            currency: "EUR",
            fetched_at: new Date().toISOString(),
          }));
        if (rows.length) {
          const { error: writeError } = await db.from("fare_cache").upsert(rows);
          if (writeError) throw new Error(writeError.message);
          stored += rows.length;
        }
      } catch (e) {
        failures.push(`${route.origin}-${route.destination} ${month}: ${(e as Error).message}`);
      }
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
  }

  // Fares for days that have passed are no use to anyone.
  await db.from("fare_cache").delete().lt("depart_date", new Date().toISOString().slice(0, 10));

  return Response.json({ routes: routes?.length ?? 0, requests, stored, failures: failures.slice(0, 20) });
});
