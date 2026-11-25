import { Suspense } from "react";
import type { Metadata } from "next";
import { CityGuidePage } from "@/components/CityGuidePage";

export const metadata: Metadata = { title: "City guides | Abroad!" };

export default function Page() {
  // Which city to show comes from the URL, which is only known in the browser.
  return (
    <Suspense fallback={<main className="page" aria-busy="true" />}>
      <CityGuidePage />
    </Suspense>
  );
}
