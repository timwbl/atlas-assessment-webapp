import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { billingMode, canUseSemesterCheckout, checkoutOffer } from "@/lib/semesterBilling";
import { publicContactAddress } from "@/lib/legal";
import { getSemesterAccess } from "@/lib/semesterAccess";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const mode = billingMode();
  if (mode === "off") return NextResponse.json({ enabled: false }, { headers });
  try {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers });
    if (!canUseSemesterCheckout(auth.user.id)) {
      return NextResponse.json({ enabled: false }, { headers });
    }
    return NextResponse.json({
      enabled: true, ...checkoutOffer(),
      contactAddress: publicContactAddress(),
      receiptEmail: auth.user.email_confirmed_at ? auth.user.email : null,
      access: await getSemesterAccess(auth)
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Der Zugangsstatus ist vorübergehend nicht verfügbar." }, { status: 503, headers });
  }
}
