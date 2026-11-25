/**
 * The pipeline's only door to the outside world: a fetcher that caches every
 * response, talks to each host one request at a time with a pause between,
 * identifies itself, and retries with backoff.
 *
 * Runs on the server only. The client never calls a third party.
 */

export interface Cache {
  get(key: string): Promise<{ body: string; storedAt: number } | null>;
  set(key: string, body: string): Promise<void>;
}

export function memoryCache(): Cache & { size: () => number } {
  const map = new Map<string, { body: string; storedAt: number }>();
  return {
    get: async (key) => map.get(key) ?? null,
    set: async (key, body) => void map.set(key, { body, storedAt: Date.now() }),
    size: () => map.size,
  };
}

const DAY = 86_400_000;

/** How long each source's answers stay good. */
export const TTL_DAYS: [RegExp, number][] = [
  [/wikidata\.org$/, 30],
  [/wikivoyage\.org$|wikipedia\.org$|wikimedia\.org$/, 14],
  [/opentripmap|overpass/, 30],
  [/open-meteo\.com$/, 365],
  [/frankfurter/, 1],
  [/photon\.komoot\.io$|nominatim/, 30],
];

/** Shortest gap between two requests to one host, in ms. Nominatim asks for one a second. */
export const MIN_GAP_MS: [RegExp, number][] = [
  [/nominatim/, 1100],
  [/photon\.komoot\.io$/, 600],
  [/overpass/, 2000],
  [/open-meteo\.com$/, 1000],
  [/./, 250],
];

const lookup = <T>(table: [RegExp, T][], host: string, fallback: T): T => table.find(([p]) => p.test(host))?.[1] ?? fallback;

export class HttpError extends Error {
  status: number;
  url: string;
  // Fields are assigned by hand: Node runs these files by stripping types, which rules out parameter properties.
  constructor(status: number, url: string) {
    super(`${status} from ${new URL(url).hostname}`);
    this.status = status;
    this.url = url;
  }
}

export interface HttpOptions {
  fetch?: typeof fetch;
  cache?: Cache;
  /** Must name the app and a way to reach its operator (Wikimedia and Nominatim require it). */
  userAgent: string;
  attempts?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface Http {
  text(url: string): Promise<string>;
  json<T = unknown>(url: string): Promise<T>;
  /** URLs fetched from the network (not the cache) since this was created. */
  fetched: string[];
}

export function createHttp(options: HttpOptions): Http {
  const doFetch = options.fetch ?? fetch;
  const cache = options.cache ?? memoryCache();
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const attempts = options.attempts ?? 3;
  const queues = new Map<string, Promise<unknown>>();
  const lastCall = new Map<string, number>();
  const fetched: string[] = [];

  async function request(url: string): Promise<string> {
    const host = new URL(url).hostname;
    const wait = lookup(MIN_GAP_MS, host, 250) - (now() - (lastCall.get(host) ?? 0));
    if (wait > 0) await sleep(wait);
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      lastCall.set(host, now());
      try {
        const res = await doFetch(url, { headers: { "User-Agent": options.userAgent, "Accept-Encoding": "gzip", Accept: "application/json, text/plain;q=0.8" } });
        if (res.ok) {
          const body = await res.text();
          // Wikimedia answers 200 with a "maxlag" error when its servers are behind:
          // wait and ask again, and on the last try ask without the limit. One
          // read is no burden, and the lag can last for hours.
          if (/^\s*\{"error":\{"code":"maxlag"/.test(body)) {
            if (attempt < attempts) {
              await sleep(1500 * attempt);
              if (attempt === attempts - 1) url = url.replace(/[?&]maxlag=\d+/, "");
              continue;
            }
            throw new HttpError(503, url);
          }
          fetched.push(url);
          return body;
        }
        lastError = new HttpError(res.status, url);
        // A missing page will still be missing next time; only busy or broken servers are retried.
        if (res.status < 500 && res.status !== 429) throw lastError;
      } catch (err) {
        lastError = err;
        if (err instanceof HttpError && err.status < 500 && err.status !== 429) throw err;
      }
      if (attempt < attempts) await sleep(500 * 2 ** attempt);
    }
    throw lastError;
  }

  async function text(url: string): Promise<string> {
    const host = new URL(url).hostname;
    const hit = await cache.get(url);
    if (hit && now() - hit.storedAt < lookup(TTL_DAYS, host, 7) * DAY) return hit.body;
    // One request at a time per host, in the order they were asked for.
    const turn = (queues.get(host) ?? Promise.resolve()).catch(() => {}).then(() => request(url));
    queues.set(host, turn);
    const body = await turn;
    await cache.set(url, body);
    return body;
  }

  return { text, json: async <T>(url: string) => JSON.parse(await text(url)) as T, fetched };
}
