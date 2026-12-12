import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { SemesterBillingPanel } from "@/components/SemesterBillingPanel";
import { MEMBER_SESSION_COOKIE } from "@/lib/memberAccess";
import { billingMode, canUseSemesterCheckout, publicSemesterCheckoutAvailable } from "@/lib/semesterBilling";
import { authenticateRequest } from "@/lib/serverAuth";

export const dynamic = "force-dynamic";

export default async function SemesterBillingPage() {
  if (billingMode() === "off") notFound();
  if (!publicSemesterCheckoutAvailable()) {
    const token = (await cookies()).get(MEMBER_SESSION_COOKIE)?.value;
    if (!token) notFound();
    const auth = await authenticateRequest(new Request("https://atlas-app.ch/abo", {
      headers: { Authorization: `Bearer ${token}` }
    }));
    if (!auth || !canUseSemesterCheckout(auth.user.id)) notFound();
  }
  return <SemesterBillingPanel />;
}
