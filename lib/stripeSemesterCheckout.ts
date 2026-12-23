import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { academicSemester, billingMode, formatSemesterEnd, SEMESTER_PRICE_RAPPEN } from "./semesterBilling";
import { CONTACT_EMAIL, TERMS_VERSION } from "./legal";
import { supabaseConfig } from "./serverAuth";

type Order = {
  attempt_id: string;
  checkout_expires_at: string;
  stripe_session_id: string | null;
  status: "pending" | "paid" | "refunded";
};

type Metadata = Record<string, string | undefined>;

type StripeSession = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  payment_status: string;
  customer_email?: string | null;
  amount_total: number;
  currency: string;
  mode: string;
  metadata?: Metadata;
  payment_intent?: string;
};

type StripeCharge = {
  metadata?: Metadata;
  refunded: boolean;
  currency: string;
  amount: number;
  amount_refunded: number;
  payment_intent?: string;
};

export type StripeEvent = {
  created?: number;
  livemode: boolean;
  type: string;
  data: { object: unknown };
};

export class BillingProblem extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function requiredMode() {
  const mode = billingMode();
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (mode === "off" || !key || !new RegExp(`^(sk|rk)_${mode}_`).test(key)) {
    throw new BillingProblem("Die Zahlungsfunktion ist nicht verfügbar.", 503);
  }
  return { key, livemode: mode === "live" };
}

export function checkoutOrigin(livemode: boolean): string {
  const raw = process.env.ATLAS_BILLING_ORIGIN;
  const origin = raw ? new URL(raw) : null;
  if (!origin || origin.username || origin.password || (livemode && origin.origin !== "https://atlas-app.ch")
    || (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "localhost"))) {
    throw new BillingProblem("Die Rückkehradresse für Zahlungen ist nicht eingerichtet.", 503);
  }
  return origin.origin;
}

export async function stripe<T>(path: string, data?: URLSearchParams, idempotencyKey?: string, version?: string): Promise<T> {
  const { key } = requiredMode();
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: data ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      ...(version ? { "Stripe-Version": version } : {}),
      ...(data ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
    },
    body: data,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) {
    if (response.status === 409) throw new BillingProblem("Der Checkout wird bereits vorbereitet. Versuche es gleich erneut.", 409);
    throw new Error(`Stripe request failed (${response.status}).`);
  }
  return response.json();
}

async function orders(query: URLSearchParams, init: RequestInit = {}): Promise<Order[]> {
  const { url } = supabaseConfig();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!key) throw new BillingProblem("Der Zahlungsspeicher ist nicht eingerichtet.", 503);
  const response = await fetch(`${url}/rest/v1/atlas_semester_orders?${query}`, {
    ...init,
    headers: {
      apikey: key,
      ...(!key.startsWith("sb_secret_") ? { Authorization: `Bearer ${key}` } : {}),
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...init.headers
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`Payment storage request failed (${response.status}).`);
  const body = await response.text();
  return body ? JSON.parse(body) : [];
}

export function stripeCheckoutUrl(url: string | null): string {
  if (url && new URL(url).origin === "https://checkout.stripe.com") return url;
  throw new Error("Stripe checkout URL missing.");
}

export async function createSemesterCheckout(userId: string, receiptEmail: string, semesterId: string): Promise<string> {
  const { livemode } = requiredMode();
  const origin = checkoutOrigin(livemode);
  if (!process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")) {
    throw new BillingProblem("Die Zahlungsbestätigung ist nicht eingerichtet.", 503);
  }
  const semester = academicSemester();
  if (semester.id !== semesterId) throw new BillingProblem("Das Semester hat gewechselt. Bitte aktualisiere den Status.", 409);
  const expiresAt = Math.min(Math.floor(Date.now() / 1000) + 3600, Math.floor(semester.endsAt / 1000) - 60);
  const freshExpiry = new Date(expiresAt * 1000).toISOString();
  const orderKey = { user_id: userId, semester_id: semester.id, livemode };
  const filter = new URLSearchParams({
    user_id: `eq.${userId}`, semester_id: `eq.${semester.id}`, livemode: `eq.${livemode}`
  });

  let [order] = await orders(filter);
  if (!order) {
    await orders(new URLSearchParams({ on_conflict: "user_id,semester_id,livemode" }), {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ ...orderKey, checkout_expires_at: freshExpiry })
    });
    [order] = await orders(filter);
  }
  if (!order) throw new Error("Semester order missing.");
  if (order.status !== "pending") throw new BillingProblem("Für dieses Semester wurde bereits eine Zahlung verarbeitet.", 409);

  if (order.stripe_session_id) {
    const current = await stripe<StripeSession>(`checkout/sessions/${encodeURIComponent(order.stripe_session_id)}`);
    if (current.status === "open") {
      if (current.metadata?.atlas_terms_version !== TERMS_VERSION || current.customer_email !== receiptEmail ||
          current.amount_total !== SEMESTER_PRICE_RAPPEN || current.currency !== "chf") {
        throw new BillingProblem("Ein früherer Checkout ist noch offen. Versuche es nach dessen Ablauf erneut.", 409);
      }
      return stripeCheckoutUrl(current.url);
    }
    if (current.status === "complete") {
      await recordPayment(current, livemode);
      throw new BillingProblem("Die Zahlung wurde bereits eingereicht. Aktualisiere den Zugangsstatus.", 409);
    }
  }

  if (expiresAt * 1000 - Date.now() < 31 * 60_000) {
    throw new BillingProblem("Das Semester endet in Kürze. Der nächste Semesterzugang ist ab Semesterbeginn buchbar.", 409);
  }

  if (order.stripe_session_id || Date.parse(order.checkout_expires_at) <= Date.now()) {
    const reset = new URLSearchParams(filter);
    reset.set("attempt_id", `eq.${order.attempt_id}`);
    reset.set("status", "eq.pending");
    [order] = await orders(reset, {
      method: "PATCH",
      body: JSON.stringify({ attempt_id: randomUUID(), checkout_expires_at: freshExpiry, stripe_session_id: null })
    });
    if (!order) throw new BillingProblem("Der Checkout wurde gerade aktualisiert. Versuche es erneut.", 409);
  }

  // Keep the idempotency key and all session parameters stable across concurrent requests and retries.
  const orderExpiry = Math.floor(Date.parse(order.checkout_expires_at) / 1000);
  if (orderExpiry * 1000 - Date.now() < 31 * 60_000) {
    throw new BillingProblem("Der vorherige Checkout läuft ab. Versuche es nach Ablauf erneut.", 409);
  }

  const fields = new URLSearchParams({
    mode: "payment",
    "allowed_payment_method_types[0]": "card",
    locale: "de",
    "branding_settings[display_name]": "ATLAS",
    "branding_settings[background_color]": "#F7F7F9",
    "branding_settings[button_color]": "#0066CC",
    "branding_settings[border_style]": "rounded",
    "branding_settings[font_family]": "inter",
    "branding_settings[icon][type]": "url",
    "branding_settings[icon][url]": "https://atlas-app.ch/icons/atlas-192.png",
    "custom_text[submit][message]": `${semester.label} · Zugang bis und mit ${formatSemesterEnd(semester.accessEndsAt)}. Verlängerung durch einen neuen Kauf.`,
    expires_at: String(orderExpiry),
    client_reference_id: userId,
    customer_email: receiptEmail,
    "payment_intent_data[receipt_email]": receiptEmail,
    "payment_intent_data[description]": `ATLAS · ${semester.label} bis ${formatSemesterEnd(semester.accessEndsAt)} · Einmalzahlung · ${CONTACT_EMAIL}`,
    success_url: `${origin}/abo?zahlung=erfolg`,
    cancel_url: `${origin}/abo?zahlung=abgebrochen`,
    "line_items[0][quantity]": "1"
  });
  const priceId = process.env.STRIPE_SEMESTER_PRICE_ID?.trim();
  if (priceId) {
    const price = await stripe<{ active: boolean; currency: string; unit_amount: number; type: string }>(
      `prices/${encodeURIComponent(priceId)}`
    );
    if (!price.active || price.currency !== "chf" || price.unit_amount !== SEMESTER_PRICE_RAPPEN || price.type !== "one_time") {
      throw new BillingProblem("Der Preis für den Semesterzugang ist nicht korrekt eingerichtet.", 503);
    }
    fields.set("line_items[0][price]", priceId);
  } else if (livemode) {
    throw new BillingProblem("Der Preis für den Semesterzugang fehlt.", 503);
  } else {
    fields.set("line_items[0][price_data][currency]", "chf");
    fields.set("line_items[0][price_data][unit_amount]", String(SEMESTER_PRICE_RAPPEN));
    fields.set("line_items[0][price_data][product_data][name]", `ATLAS · ${semester.label}`);
  }
  const metadata = { atlas_terms_version: TERMS_VERSION, atlas_user_id: userId, atlas_semester_id: semester.id, atlas_attempt_id: order.attempt_id };
  for (const [key, value] of Object.entries(metadata)) {
    fields.set(`metadata[${key}]`, value);
    fields.set(`payment_intent_data[metadata][${key}]`, value);
  }
  const checkout = await stripe<StripeSession>("checkout/sessions", fields, `atlas-semester-${order.attempt_id}`);
  filter.set("attempt_id", `eq.${order.attempt_id}`);
  const [saved] = await orders(filter, { method: "PATCH", body: JSON.stringify({ stripe_session_id: checkout.id }) });
  if (!saved) throw new Error("Stripe checkout could not be linked to the semester order.");
  return stripeCheckoutUrl(checkout.url);
}

export function readStripeEvent(payload: string, header: string): StripeEvent {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret?.startsWith("whsec_")) throw new BillingProblem("Webhook nicht konfiguriert.", 503);
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => /^t=[0-9]+$/.test(part))?.slice(2) || "";
  const validTime = timestamp && Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) <= 300;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest();
  const signed = validTime && parts.some((part) =>
    /^v1=[0-9a-f]{64}$/i.test(part) && timingSafeEqual(Buffer.from(part.slice(3), "hex"), expected)
  );
  if (!signed) throw new BillingProblem("Ungültige Webhook-Signatur.", 400);
  try {
    const event = JSON.parse(payload) as StripeEvent;
    if (typeof event.type !== "string" || typeof event.livemode !== "boolean" || !event.data?.object) throw new Error();
    return event;
  } catch {
    throw new BillingProblem("Ungültiges Stripe-Ereignis.", 400);
  }
}

export async function applyStripeEvent(event: StripeEvent): Promise<void> {
  if ((event.data.object as StripeSession).metadata?.atlas_purpose === "atlas_support") return;
  const { livemode } = requiredMode();
  if (event.livemode !== livemode) throw new BillingProblem("Falscher Stripe-Modus.", 400);
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    await recordPayment(event.data.object as StripeSession, livemode);
  }
  if (event.type === "charge.refunded") {
    const charge = event.data.object as StripeCharge;
    if (!charge.refunded || charge.currency !== "chf" || charge.amount !== SEMESTER_PRICE_RAPPEN
      || charge.amount_refunded !== charge.amount || !charge.payment_intent) return;
    const intent = await stripe<{ metadata?: Metadata }>(`payment_intents/${encodeURIComponent(charge.payment_intent)}`);
    await updatePayment(intent.metadata, charge.payment_intent, livemode, "refunded");
  }
}

async function recordPayment(session: StripeSession, livemode: boolean): Promise<void> {
  if (session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid"
    || session.amount_total !== SEMESTER_PRICE_RAPPEN || session.currency !== "chf" || !session.payment_intent) return;
  await updatePayment(session.metadata, session.payment_intent, livemode, "paid");
}

async function updatePayment(metadata: Metadata | undefined, intent: string, livemode: boolean, status: "paid" | "refunded") {
  if (!metadata?.atlas_attempt_id || !metadata.atlas_user_id || !metadata.atlas_semester_id) return;
  await orders(new URLSearchParams({
    attempt_id: `eq.${metadata.atlas_attempt_id}`,
    user_id: `eq.${metadata.atlas_user_id}`,
    semester_id: `eq.${metadata.atlas_semester_id}`,
    livemode: `eq.${livemode}`,
    status: status === "paid" ? "eq.pending" : "in.(pending,paid)"
  }), { method: "PATCH", body: JSON.stringify({ status, stripe_payment_intent_id: intent }) });
}
