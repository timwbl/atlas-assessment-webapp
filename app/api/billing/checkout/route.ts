import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { billingMode, canUseSemesterCheckout } from "@/lib/semesterBilling";
import { getSemesterAccess } from "@/lib/semesterAccess";
import { BillingProblem, createSemesterCheckout } from "@/lib/stripeSemesterCheckout";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (billingMode() === "off") return NextResponse.json({ error: "Zahlungen sind deaktiviert." }, { status: 404, headers });
  try {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers });
    if (!canUseSemesterCheckout(auth.user.id)) {
      return NextResponse.json({ error: "Zahlungen sind deaktiviert." }, { status: 404, headers });
    }
    const access = await getSemesterAccess(auth);
    if (access !== "payment_required") {
      return NextResponse.json({ error: "Dein Zugang ist bereits freigeschaltet." }, { status: 409, headers });
    }
    return NextResponse.json({ url: await createSemesterCheckout(auth.user.id) }, { headers });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof BillingProblem ? error.message : "Der Checkout ist vorübergehend nicht verfügbar." },
      { status: error instanceof BillingProblem ? error.status : 503, headers }
    );
  }
}
