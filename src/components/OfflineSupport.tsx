"use client";

import { useEffect } from "react";
import { CITIES } from "@/data/cities";
import { guideUrl } from "@/kb/useGuide";
import { useSemester } from "@/lib/store";
import { tripCityIds } from "@/lib/model";

/**
 * Registers the service worker so the app opens with no signal. Production
 * only: in development a cache between you and your edits is just confusing,
 * so any worker left over from a production run on this address is removed.
 *
 * Once the worker is running it also fetches the guides for your home city,
 * your wishlist and your trips, so they are saved for reading offline.
 */
export function OfflineSupport() {
  const semester = useSemester((s) => s.semester);
  const wishlist = useSemester((s) => s.wishlist);
  const trips = useSemester((s) => s.trips);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister()));
      return;
    }
    const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") void register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !navigator.onLine) return;
    const ids = new Set([semester?.cityId, ...wishlist.map((w) => w.cityId), ...trips.flatMap(tripCityIds)]);
    const urls = [...ids].filter((id): id is string => Boolean(id && CITIES[id]?.kb)).map(guideUrl);
    if (urls.length === 0) return;
    let live = true;
    void navigator.serviceWorker.ready.then(() => {
      if (!live) return;
      // The worker stores each response as it passes through.
      // Each trip's places too, so its trip pass shows the days with no signal.
      const places = [...new Set(trips.flatMap(tripCityIds))].map((id) => `/kb/places/${id}.json`);
      for (const url of ["/kb/countries.json", "/kb/stubs.json", ...urls, ...places]) void fetch(url).catch(() => {});
    });
    return () => {
      live = false;
    };
  }, [semester, wishlist, trips]);

  return null;
}
