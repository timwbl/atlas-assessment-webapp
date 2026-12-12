import { SettingsPageClient } from "@/components/SettingsPageClient";
import { billingMode } from "@/lib/semesterBilling";

export default function SettingsPage() {
  return <SettingsPageClient showSemesterAccess={billingMode() !== "off"} />;
}
