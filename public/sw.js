// Abroad! service worker: makes the app open and work with no signal.
//
// Everything the app needs is static files plus data saved on the device, so
// offline support is simple:
//   - Build assets, the globe texture and icons never change under the same
//     URL, so they are served from the cache first.
//   - City guides (/kb/) are fetched fresh when online and kept, so the ones
//     for your wishlist and trips can be read with no signal.
//   - Pages are fetched fresh when online and fall back to the cached copy
//     when the network is down.
// Nothing from other origins is ever cached or intercepted.

const CACHE = "abroad-v2";
const PAGES = ["/", "/onboarding", "/schedule", "/budget", "/friends", "/stickers", "/wrapped", "/trip", "/trip/pass", "/city"];
const STATIC = ["/globe/earth.png", "/icons/icon-192.png", "/icons/icon-512.png", "/manifest.webmanifest"];

const isAsset = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/globe/") || url.pathname.startsWith("/icons/");

async function precache() {
  const cache = await caches.open(CACHE);
  const assets = new Set(STATIC);
  // Cache each page, and pull the scripts, styles and fonts it names along with it.
  await Promise.all(
    PAGES.map(async (page) => {
      try {
        const res = await fetch(page, { cache: "reload" });
        if (!res.ok) return;
        await cache.put(page, res.clone());
        const html = await res.text();
        for (const match of html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)) assets.add(match[0]);
      } catch {
        // Offline during install: whatever is missing gets cached on first use.
      }
    }),
  );
  await Promise.all([...assets].map((url) => cache.add(url).catch(() => {})));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function networkFirst(request, fallbackKey) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok && request.mode === "navigate") cache.put(fallbackKey, res.clone());
    return res;
  } catch (error) {
    // The query string (which trip, which tab) is read in the browser, so one
    // cached copy of the page serves every variant of it.
    const hit = (await cache.match(fallbackKey)) ?? (await cache.match(request, { ignoreSearch: true }));
    if (hit) return hit;
    throw error;
  }
}

// City guides: fresh when online, the last copy seen when not.
async function freshThenCached(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (error) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isAsset(url)) {
    event.respondWith(cacheFirst(request));
  } else if (url.pathname.startsWith("/kb/")) {
    event.respondWith(freshThenCached(request));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, url.pathname));
  }
  // Anything else (data requests the framework makes while navigating) goes
  // straight to the network; if it fails, the framework falls back to a full
  // page load, which the branch above answers from the cache.
});
