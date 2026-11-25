import type { Metadata } from "next";
import { BudgetPage } from "@/components/BudgetPage";

export const metadata: Metadata = { title: "Budget | Abroad!" };

export default function Page() {
  return <BudgetPage />;
}
