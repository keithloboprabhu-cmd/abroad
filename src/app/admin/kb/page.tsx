import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminKb } from "@/components/AdminKb";

export const metadata: Metadata = { title: "Guide review queue | Abroad!", robots: { index: false } };

export default function Page() {
  // Admin sign-in arrives with Supabase. Until then the queue only exists in
  // development, where it reads the guides built into public/kb.
  if (process.env.NODE_ENV === "production") notFound();
  return <AdminKb />;
}
