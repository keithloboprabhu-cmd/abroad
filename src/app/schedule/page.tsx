import type { Metadata } from "next";
import { SchedulePage } from "@/components/SchedulePage";

export const metadata: Metadata = { title: "Class schedule | Abroad!" };

export default function Page() {
  return <SchedulePage />;
}
