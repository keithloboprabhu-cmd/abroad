import type { Metadata } from "next";
import { FriendsPage } from "@/components/FriendsPage";

export const metadata: Metadata = { title: "Friends | Abroad!" };

export default function Page() {
  return <FriendsPage />;
}
