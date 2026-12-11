import { after, type NextRequest } from "next/server";
import { fareCacheConfig, readFares, watchFares } from "@/lib/fareCache";
import { parseFareQuery } from "@/lib/fareQuery";

/**
 * GET /api/fares?from=LON&to=ROM,PAR&start=2027-01-06&end=2027-05-10
 *
 * The cached fares for a semester's routes, read from Supabase on the server,
 * so the browser never calls an outside service. `{ live: false }` until
 * Supabase is connected, and the app keeps its sample fares.
 *
 * Every request also notes the routes as wanted, after the response is sent,
 * so the nightly job fetches them.
 */
export async function GET(request: NextRequest) {
  const query = parseFareQuery(request.nextUrl.searchParams);
  if ("error" in query) return Response.json({ error: query.error }, { status: 400 });

  const cfg = fareCacheConfig();
  if (!cfg) return Response.json({ live: false }, { headers: { "Cache-Control": "public, max-age=300" } });

  let quotes;
  try {
    quotes = await readFares(cfg, query);
  } catch (e) {
    console.error((e as Error).message);
    return Response.json({ error: "The fare cache is unavailable" }, { status: 503 });
  }

  after(() => watchFares(cfg, query).catch((e: Error) => console.error(e.message)));

  // Fares change once a night, so the CDN can answer repeats for an hour.
  return Response.json({ live: true, quotes }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=82800" } });
}
