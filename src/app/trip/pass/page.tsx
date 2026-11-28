import { Suspense } from "react";
import type { Metadata } from "next";
import { TripPass } from "@/components/TripPass";

export const metadata: Metadata = { title: "Trip pass | Abroad!" };

export default function Page() {
  // The trip comes from the URL, which is only known in the browser.
  return (
    <Suspense fallback={<main className="page" aria-busy="true" />}>
      <TripPass />
    </Suspense>
  );
}
