import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { validSupportAmount } from "@/lib/supportAmount";
import { CONTACT_EMAIL } from "@/lib/legal";

export const runtime = "nodejs";
const origin = "https://atlas-app.ch";
const purpose = "atlas_support";
const endpoint = "https://api.stripe.com/v1/checkout/sessions";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers });
const unavailable = () => reply({error:"Die Unterstützung ist gerade nicht verfügbar. Bitte versuche es später erneut."},503);

// Keep this independent of all semester entitlements. No user ID, learning data or semester
// references are sent. Stripe owns the payment record and sends the receipt.
export async function POST(request: Request) {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  const source = request.headers.get("origin");
  const live = /^(sk|rk)_live_/.test(key || "");
  const local = process.env.NODE_ENV !== "production" && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(source || "");
  const allowed = live ? source === origin && process.env.ATLAS_SUPPORT_ENABLED !== "false" :
    local && /^(sk|rk)_test_/.test(key || "");
  if (!allowed || !key || !source) return unavailable();
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 1024) return reply({error:"Ungültige Anfrage."},400);
  try {
    const account = await authenticateRequest(request);
    if (!account) return reply({error:"Bitte melde dich erneut an."},401);
    const email = account.user.email;
    if (!email || !account.user.email_confirmed_at) return reply({error:"Bitte bestätige zuerst deine Konto-E-Mail-Adresse."},403);
    const body = await request.json().catch(()=>null);
    const stripeHeaders = { Authorization: `Bearer ${key}`, "Stripe-Version":"2026-11-18.endive" };
    if (body?.sessionId !== undefined) {
      const id = body.sessionId;
      if (typeof id !== "string" || !/^cs_(?:test|live)_[a-zA-Z0-9]{10,180}$/.test(id))
        return reply({error:"Ungültige Zahlungsreferenz."},400);
      const response = await fetch(`${endpoint}/${id}`,{
        headers:stripeHeaders, cache:"no-store", signal:AbortSignal.timeout(10000)
      });
      if (!response.ok) return unavailable();
      const session = await response.json();
      if (session.metadata?.atlas_purpose !== purpose || session.customer_email !== email ||
          session.livemode !== live || session.mode !== "payment" || session.currency !== "chf" ||
          !validSupportAmount(session.amount_total)) return reply({error:"Keine passende Zahlung gefunden."},404);
      if (session.status !== "complete" || session.payment_status !== "paid") return reply({paid:false});
      return reply({paid:true, amount:session.amount_total});
    }
    const amount = body?.amount;
    if (!validSupportAmount(amount) || typeof body?.attempt !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.attempt))
      return reply({error:"Bitte gib einen gültigen Betrag ab CHF 0.50 an."},400);
    const attempt = createHash("sha256").update(`${account.user.id}:${body.attempt}`).digest("hex");
    const fields = new URLSearchParams({
      mode:"payment", locale:"de", customer_email:email,
      success_url:`${source}/#atlas-support={CHECKOUT_SESSION_ID}`, cancel_url:`${source}/#atlas-support=cancelled`,
      "metadata[atlas_purpose]":purpose,
      "payment_intent_data[metadata][atlas_purpose]":purpose,
      "payment_intent_data[receipt_email]":email,
      "payment_intent_data[description]":`ATLAS · Freiwilliger Beitrag für die Lernplattform · ${CONTACT_EMAIL}`,
      "line_items[0][quantity]":"1",
      "line_items[0][price_data][currency]":"chf",
      "line_items[0][price_data][unit_amount]":String(amount),
      "line_items[0][price_data][product_data][name]":"ATLAS unterstützen",
      "line_items[0][price_data][product_data][description]":"Freiwilliger, einmaliger Beitrag für die Nutzung von ATLAS. Kein Abo und keine zusätzliche Freischaltung."
    });
    const response = await fetch(endpoint,{
      method:"POST", cache:"no-store", signal:AbortSignal.timeout(12000),
      headers:{...stripeHeaders, "Content-Type":"application/x-www-form-urlencoded", "Idempotency-Key":`atlas-support-${attempt}`},
      body:fields
    });
    if (!response.ok) {
      const failure = await response.json().catch(()=>null);
      console.warn("ATLAS support checkout",response.status,failure?.error?.type,failure?.error?.code,response.headers.get("request-id"));
      return unavailable();
    }
    const checkout = await response.json();
    if (checkout.livemode !== live || checkout.mode !== "payment" || checkout.amount_total !== amount ||
        checkout.currency !== "chf" || checkout.metadata?.atlas_purpose !== purpose ||
        !checkout.url || new URL(checkout.url).origin !== "https://checkout.stripe.com") return unavailable();
    return reply({url:checkout.url});
  } catch {
    return unavailable();
  }
}
