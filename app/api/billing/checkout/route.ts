import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { billingMode, canUseSemesterCheckout, checkoutOffer } from "@/lib/semesterBilling";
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
    const receiptEmail = auth.user.email;
    if (!receiptEmail || !auth.user.email_confirmed_at) {
      return NextResponse.json({ error: "Bitte bestätige zuerst deine Konto-E-Mail-Adresse." }, { status: 403, headers });
    }
    const body = await request.json().catch(() => null);
    if (body?.accepted !== true) {
      return NextResponse.json({ error: "Bitte bestätige die Nutzungsbedingungen." }, { status: 400, headers });
    }
    const offer = checkoutOffer();
    if (body.semesterId !== offer.semesterId || body.accessEndsAt !== offer.accessEndsAt ||
        body.priceRappen !== offer.priceRappen || body.termsVersion !== offer.termsVersion ||
        body.test !== offer.test || body.receiptEmail !== receiptEmail) {
      return NextResponse.json({ error: "Die Bestellangaben haben sich geändert. Aktualisiere den Status und prüfe die Angaben erneut." }, { status: 409, headers });
    }
    return NextResponse.json({ url: await createSemesterCheckout(auth.user.id, receiptEmail, offer.semesterId) }, { headers });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof BillingProblem ? error.message : "Der Checkout ist vorübergehend nicht verfügbar." },
      { status: error instanceof BillingProblem ? error.status : 503, headers }
    );
  }
}
