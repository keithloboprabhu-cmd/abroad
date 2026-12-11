/**
 * Server-side access to the fare cache in Supabase, over its REST API with
 * plain fetch. Only the Next server imports this: the key is a server secret,
 * and the browser only ever talks to /api/fares.
 *
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
 * Without them the app stays on sample fares.
 */
import type { FareQuery } from "./fareQuery";
import type { FareQuote } from "./model";

export interface FareCacheConfig {
  url: string;
  key: string;
}

export function fareCacheConfig(env: Record<string, string | undefined> = process.env): FareCacheConfig | null {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/+$/, ""), key } : null;
}

/** New-style secret keys (sb_secret_...) go in the apikey header only; legacy JWT keys in both. */
function headers(cfg: FareCacheConfig): Record<string, string> {
  return cfg.key.startsWith("sb_") ? { apikey: cfg.key } : { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` };
}

interface FareRow {
  origin: string;
  destination: string;
  depart_date: string;
  return_date: string;
  price: number | string;
  currency: string;
  fetched_at: string;
}

const PAGE = 1000;
const MAX_PAGES = 20;

/** Every cached fare on the query's routes and dates, oldest departure first. */
export async function readFares(cfg: FareCacheConfig, q: FareQuery, fetcher: typeof fetch = fetch): Promise<FareQuote[]> {
  if (q.destinations.length === 0) return [];
  const params = new URLSearchParams({
    select: "origin,destination,depart_date,return_date,price,currency,fetched_at",
    origin: `eq.${q.origin}`,
    destination: `in.(${q.destinations.join(",")})`,
    order: "destination,depart_date,return_date",
  });
  params.append("depart_date", `gte.${q.start}`);
  params.append("depart_date", `lte.${q.end}`);

  const out: FareQuote[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE;
    const res = await fetcher(`${cfg.url}/rest/v1/fare_cache?${params}`, {
      headers: { ...headers(cfg), "Range-Unit": "items", Range: `${from}-${from + PAGE - 1}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`fare_cache read failed: HTTP ${res.status}`);
    const rows = (await res.json()) as FareRow[];
    for (const r of rows) {
      const price = Number(r.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      out.push({ origin: r.origin, destination: r.destination, departDate: r.depart_date, returnDate: r.return_date, price, currency: r.currency, fetchedAt: r.fetched_at });
    }
    if (rows.length < PAGE) break;
  }
  return out;
}

/** Tells the nightly job these routes are wanted. */
export async function watchFares(cfg: FareCacheConfig, q: FareQuery, fetcher: typeof fetch = fetch): Promise<void> {
  if (q.destinations.length === 0) return;
  const res = await fetcher(`${cfg.url}/rest/v1/rpc/watch_fares`, {
    method: "POST",
    headers: { ...headers(cfg), "Content-Type": "application/json" },
    body: JSON.stringify({ p_origin: q.origin, p_destinations: q.destinations, p_from: q.start, p_to: q.end }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`watch_fares failed: HTTP ${res.status}`);
}
