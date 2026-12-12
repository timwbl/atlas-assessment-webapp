import { SettingsPageClient } from "@/components/SettingsPageClient";
import { publicSemesterCheckoutAvailable } from "@/lib/semesterBilling";

export default function SettingsPage() {
  return <SettingsPageClient showSemesterAccess={publicSemesterCheckoutAvailable()} />;
}
