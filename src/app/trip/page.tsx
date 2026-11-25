import { Suspense } from "react";
import type { Metadata } from "next";
import { TripPage } from "@/components/TripPage";

export const metadata: Metadata = { title: "Plan a trip | Abroad!" };

export default function Page() {
  // The window id comes from the URL, which is only known in the browser.
  return (
    <Suspense fallback={<main className="page" aria-busy="true" />}>
      <TripPage />
    </Suspense>
  );
}
