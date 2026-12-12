import { notFound } from "next/navigation";
import { SemesterBillingPanel } from "@/components/SemesterBillingPanel";
import { billingMode } from "@/lib/semesterBilling";

export const dynamic = "force-dynamic";

export default function SemesterBillingPage() {
  if (billingMode() === "off") notFound();
  return <SemesterBillingPanel />;
}
