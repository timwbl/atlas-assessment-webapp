import { applyDealEvent } from "@/lib/christmasBilling";
import { NextResponse } from "next/server";
import { billingMode } from "@/lib/semesterBilling";
import { applyStripeEvent, BillingProblem, readStripeEvent } from "@/lib/stripeSemesterCheckout";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (billingMode() === "off") return NextResponse.json({ error: "Zahlungen sind deaktiviert." }, { status: 404 });
  try {
    const event = readStripeEvent(await request.text(), request.headers.get("stripe-signature") || "");
    if (!await applyDealEvent(event)) await applyStripeEvent(event);
    return NextResponse.json({ received: true });
  } catch (error) {
    const status = error instanceof BillingProblem ? error.status : 503;
    return NextResponse.json({ error: "Stripe-Ereignis konnte nicht verarbeitet werden." }, { status });
  }
}
