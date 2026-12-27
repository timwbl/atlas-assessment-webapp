import { billingMode } from "./semesterBilling";
import { publicContactAddress } from "./legal";
import { supabaseConfig, type AuthenticatedRequest } from "./serverAuth";
import { BillingProblem, checkoutOrigin, requiredMode, stripe, stripeCheckoutUrl, type StripeEvent } from "./stripeSemesterCheckout";
import { inSale, offer, SALE_CAPACITY, SALE_END, SALE_START, type DealStatus } from "./christmasOffer";

type Reservation = {
  attempt: string; account: string; live: boolean; expires_at: string;
  session_id: string | null; intent: string | null; paid_at: string | null; refunded: number;
  state: "creating" | "open" | "processing" | "released" | "paid" | "refunded" | "reversing" | "reversed";
};
type Status = { closed: boolean; eligible: boolean; automatic: boolean; now: number; order: Reservation | null };
type Meta = Record<string,string>;
type Charge = { id: string; payment_intent: string; amount: number; amount_refunded: number;
  paid: boolean; captured: boolean; currency: string; refunded: boolean };
type Intent = { id: string; metadata: Meta; status: string; amount_received: number;
  currency: string; latest_charge: Charge | null };
type Session = { id: string; metadata: Meta; mode: string; status: string; currency: string;
  client_reference_id: string; payment_status: string; amount_total: number; customer_email: string;
  url: string | null; livemode: boolean; payment_intent: Intent | null };

const purpose = "atlas_xmas_fs27";
const unavailable = () => new BillingProblem("Dieses Angebot ist derzeit nicht verfügbar.",409);
const key = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();

// Same authenticated transport and strict Checkout URL allowlist as the regular sale.
class StripeClient {
  request<T>(path: string, data?: URLSearchParams, idempotencyKey?: string) {
    return stripe<T>(path, data, idempotencyKey, "2026-12-16.endive");
  }
}
const client = new StripeClient();

export function released() {
  if (process.env.ATLAS_XMAS_FS27_ENABLED !== "true" || process.env.ATLAS_PLUS_PAUSED === "true"
      || !inSale(Date.now()) || !key() || !process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")) return false;
  const { livemode } = requiredMode();
  checkoutOrigin(livemode);
  return !!publicContactAddress() && /^price_[a-zA-Z0-9]+$/.test(process.env.STRIPE_XMAS_FS27_PRICE_ID || "")
    && /^pmc_[a-zA-Z0-9]+$/.test(process.env.STRIPE_XMAS_FS27_PMC || "")
    && (!livemode || (process.env.ATLAS_BILLING_ORIGIN === "https://atlas-app.ch"
       && (!process.env.CONTEXT || process.env.CONTEXT === "production")));
}

type Operation = "status" | "claim" | "seen" | "yield" | "reserve" | "bind" | "read" | "processing"
  | "release" | "settle" | "reverse" | "reversed" | "sweep" | "admin";
export async function campaign<T>(op: Operation, uid: string | null, args: Record<string,unknown> = {}): Promise<T> {
  const secret = key();
  if (!secret || billingMode() === "off") throw unavailable();
  const result = await fetch(`${supabaseConfig().url}/rest/v1/rpc/atlas_xmas27_run`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: secret,
      ...(!secret.startsWith("sb_secret_") ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify({ op, production: billingMode() === "live", uid, args }),
    cache: "no-store", signal: AbortSignal.timeout(8000)
  });
  if (!result.ok) throw new Error("Campaign storage unavailable");
  return result.json();
}

let checkedPrice = "";
let checkedUntil = 0;
async function verifyPrice() {
  const price = process.env.STRIPE_XMAS_FS27_PRICE_ID!;
  const pmc = process.env.STRIPE_XMAS_FS27_PMC!;
  const cache = billingMode() + price + pmc;
  if (cache === checkedPrice && Date.now() < checkedUntil) return;
  const [row,methods] = await Promise.all([
    client.request<{active:boolean;livemode:boolean;currency:string;unit_amount:number;type:string}>(
      "prices/" + encodeURIComponent(price)),
    client.request<{active:boolean;livemode:boolean;card?:{available:boolean}}>(
      "payment_method_configurations/" + encodeURIComponent(pmc))
  ]);
  if (!methods.active || methods.livemode !== requiredMode().livemode || !methods.card?.available) throw unavailable();
  if (!row.active || row.livemode !== requiredMode().livemode || row.currency !== "chf"
      || row.type !== "one_time" || row.unit_amount !== offer.priceRappen) throw unavailable();
  checkedPrice = cache;
  checkedUntil = Date.now() + 60_000;
}

// Read-only check for the protected admin page. Never claim a prompt or a slot.
export async function adminSaleStatus(stats: {sold:number; remaining:number}) {
  if (Date.now() < SALE_START) return "Der Vorverkauf hat noch nicht begonnen.";
  if (Date.now() >= SALE_END) return "Der Vorverkauf ist beendet.";
  if (stats.sold >= SALE_CAPACITY) return "Ausverkauft.";
  if (stats.remaining === 0) return "Alle übrigen Plätze sind derzeit reserviert.";
  try {
    if (!released()) return "Vorverkauf nicht freigeschaltet.";
    await verifyPrice();
    return "Vorverkauf aktiv · Einmalpreis CHF 4.– und Kartenzahlung bei Stripe geprüft.";
  } catch {
    return "Der Stripe-Preis oder die Zahlungskonfiguration konnte nicht bestätigt werden.";
  }
}

function matches(meta: Meta | undefined, order: Reservation) {
  return meta?.atlas_purpose === purpose && meta.atlas_attempt_id === order.attempt
    && meta.atlas_user_id === order.account && meta.atlas_semester_id === offer.semesterId;
}

function checkSession(session: Session, order: Reservation) {
  if (!matches(session.metadata,order) || session.client_reference_id !== order.account
    || (order.session_id && order.session_id !== session.id) || session.mode !== "payment"
    || session.livemode !== order.live || session.amount_total !== offer.priceRappen || session.currency !== "chf") {
    throw new Error("Checkout mismatch");
  }
}

const sessionPath = (id: string) => "checkout/sessions/" + encodeURIComponent(id);
async function retrieve(order: Reservation) {
  if (!order.session_id) throw unavailable();
  const session = await client.request<Session>(sessionPath(order.session_id) + "?expand[]=payment_intent.latest_charge");
  checkSession(session,order);
  return session;
}

async function write(order: Reservation, op: Operation, fields: Record<string,unknown> = {}) {
  const saved = await campaign<Reservation | null>(op, order.account, {
    attempt: order.attempt, session: order.session_id, ...fields
  });
  if (!saved) throw new Error("Checkout no longer linked");
  return saved;
}

// Always re-read Stripe. An old event cannot overwrite a later refund or
// release a place while payment is still possible. The browser has no vote.
async function reconcile(order: Reservation, cancel = false, event?: StripeEvent) {
  if (order.state === "creating") {
    if (Date.parse(order.expires_at)<=Date.now()) return write(order,"release");
    return order;
  }
  if (["refunded","reversed"].includes(order.state)) return order;
  // Defensive compensation for a provider-side success after a confirmed
  // terminal failure. Never touch the slot or entitlement of the new attempt.
  if (order.state==="released" && (!order.session_id || !event ||
      !["payment_intent.succeeded","checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type))) return order;
  let session = await retrieve(order);
  if (session.status === "open" && (cancel || Date.now() >= SALE_END || Date.now() >= Date.parse(order.expires_at))) {
    try {
      await client.request(sessionPath(session.id)+"/expire",new URLSearchParams(), "expire-"+order.attempt);
    } catch { /* A simultaneous completion can win. Inspect the canonical state below. */ }
    session = await retrieve(order);
    if (session.status === "open") throw new Error("Checkout still payable");
  }
  const pi = session.payment_intent;
  // Stripe may deliver the intent event before the associated Session reads
  // as paid. Ask for redelivery so the original timestamp survives midnight.
  if (event?.type==="payment_intent.succeeded" && (session.status!=="complete" ||
      session.payment_status!=="paid" || (event.data.object as Intent).id!==pi?.id)) {
    throw new Error("Payment not yet reflected in Checkout");
  }
  if (session.status === "open") return order;
  if (session.payment_status !== "paid") {
    const failed = event?.type === "checkout.session.async_payment_failed"
      && (event.data.object as Session).id === session.id;
    if ((session.status === "expired" || failed) &&
        (!pi || ["canceled","requires_payment_method"].includes(pi.status))) return write(order,"release");
    return write(order,"processing");
  }
  const charge = pi?.latest_charge;
  if (session.status !== "complete" || !pi || pi.status !== "succeeded" || !matches(pi.metadata,order)
      || pi.currency !== "chf" || pi.amount_received !== offer.priceRappen
      || !charge?.paid || !charge.captured || charge.amount !== offer.priceRappen || charge.currency !== "chf"
      || charge.payment_intent !== pi.id || (order.intent && order.intent !== pi.id)) throw new Error("Unverified payment");

  // PI creation, the return URL and webhook delivery time are not payment timestamps.
  const proof = event?.type === "payment_intent.succeeded" && (event.data.object as Intent).id === pi.id
    && (event.data.object as Intent).status === "succeeded" ? event.created : undefined;
  // A signed paid session before the deadline is also sufficient evidence.
  // A later session event is NOT proof of late payment. Wait for PI success.
  const completed = event && ["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)
    && (event.data.object as Session).id===session.id && (event.data.object as Session).payment_status==="paid"
    && event.created && inSale(event.created*1000) ? event.created : undefined;
  const paidAt = order.paid_at ? Date.parse(order.paid_at)/1000 : proof ?? completed ??
    (inSale(Date.now()) ? Math.floor(Date.now()/1000) : undefined);
  if (!paidAt) return write(order,"processing"); // wait for the signed success event
  const fields = { paidAt, intent:pi.id, refunded:charge.amount_refunded };
  const result = await write(order,inSale(paidAt*1000) ? "settle" : "reverse",fields);
  if (result.state==="released" && !charge.refunded) {
    await client.request("refunds",new URLSearchParams({payment_intent:pi.id}),"xmas27-refund-"+pi.id);
    return result;
  }
  if (result.state === "reversing") {
    if (charge.refunded && charge.amount_refunded === offer.priceRappen) return write(order,"reversed",fields);
    const refund = await client.request<{status:string}>("refunds",
      new URLSearchParams({payment_intent:pi.id}),"xmas27-refund-"+pi.id);
    if (refund.status === "succeeded") return write(order,"reversed",{...fields,refunded:offer.priceRappen});
  }
  return result;
}

export async function applyDealEvent(event: StripeEvent) {
  const object = event.data.object as { id: string; metadata?: Meta; payment_intent?: string };
  if (!object.metadata?.atlas_purpose && event.type==="charge.refunded" && object.payment_intent
      && (event.data.object as Charge).amount===offer.priceRappen && event.livemode===requiredMode().livemode) {
    const intent = await client.request<Intent>("payment_intents/"+encodeURIComponent(object.payment_intent));
    object.metadata=intent.metadata;
  }
  if (object.metadata?.atlas_purpose !== purpose) return false;
  if (event.livemode !== requiredMode().livemode) throw new BillingProblem("Falscher Modus",400);
  if (!["checkout.session.completed","checkout.session.expired","checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed","payment_intent.succeeded","charge.refunded"].includes(event.type)) return true;
  const order = await campaign<Reservation | null>("read",null,{attempt:object.metadata.atlas_attempt_id});
  if (!order || !matches(object.metadata,order)) throw new Error("Unknown attempt");
  if (event.type.startsWith("checkout.") && order.session_id && object.id !== order.session_id) throw new Error("Wrong session");
  if (order.state === "creating" && event.type !== "checkout.session.expired") throw new Error("Binding pending");
  await reconcile(order,false,event);
  return true;
}

export async function dealStatus(auth: AuthenticatedRequest, cancelAttempt?: string): Promise<DealStatus> {
  const id = auth.user.id;
  const active = released();
  let status = await campaign<Status>("status",id);
  const order = status.order;
  if (order && ["creating","open","processing"].includes(order.state)) {
    const cancel = !!cancelAttempt && cancelAttempt === order.attempt;
    const updated = await reconcile(order,cancel || !active || !status.eligible);
    if (updated.state !== order.state) status = await campaign<Status>("status",id);
  }
  const receipt = status.order?.state;
  if (receipt === "paid" || receipt === "refunded" || receipt === "processing") {
    return {now:status.now,receipt,returned:status.order?.refunded};
  }
  if (!active || !status.eligible || !auth.user.email_confirmed_at || !auth.user.email) {
    return { now:status.now, closed:!active || status.closed };
  }
  await verifyPrice();
  return {now:status.now,automatic:status.automatic,available:true,email:auth.user.email,
    address:publicContactAddress(),test:billingMode()==="test"};
}

export async function checkoutDeal(auth: AuthenticatedRequest, input: Record<string,unknown>) {
  const {id,email} = auth.user;
  if (!released() || !email || !auth.user.email_confirmed_at) throw unavailable();
  const {livemode} = requiredMode();
  const expected = { ...offer, email, test:!livemode, accepted:true };
  if (Object.entries(expected).some(([k,v])=>input[k]!==v)) throw new BillingProblem("Bitte prüfe die Bestellangaben erneut.",400);
  const status = await dealStatus(auth);
  if (!status.available) throw unavailable();
  const order = await campaign<Reservation | null>("reserve",id);
  if (!order || !released()) throw unavailable();
  if (order.session_id) {
    const current = await retrieve(order);
    if (current.status !== "open" || current.customer_email !== email
      || current.metadata.atlas_terms_version !== offer.termsVersion) throw unavailable();
    if (!released() || Date.now()>=Date.parse(order.expires_at)) throw unavailable();
    return stripeCheckoutUrl(current.url);
  }
  const origin = checkoutOrigin(livemode);
  const label = "ATLAS+ · Frühlingssemester 2027 · 1. Februar bis 31. August 2027 · Einmalzahlung, kein Abo";
  const fields = new URLSearchParams({
    mode:"payment",locale:"de",customer_email:email,client_reference_id:id,
    payment_method_configuration:process.env.STRIPE_XMAS_FS27_PMC!,
    "adaptive_pricing[enabled]":"false",
    "line_items[0][price]":process.env.STRIPE_XMAS_FS27_PRICE_ID!, "line_items[0][quantity]":"1",
    "payment_intent_data[receipt_email]":email, "payment_intent_data[description]":label,
    "custom_text[submit][message]":label, expires_at:String(Date.parse(order.expires_at)/1000),
    success_url:origin+"/settings?fs27=pruefen",cancel_url:origin+"/settings?fs27=abbruch&attempt="+order.attempt,
    integration_identifier:"atlas_fs27_"+order.attempt.slice(0,8).replace(/[0-9]/g,d=>String.fromCharCode(103+Number(d)))
  });
  const metadata = {atlas_purpose:purpose,atlas_user_id:id,atlas_attempt_id:order.attempt,
    atlas_semester_id:offer.semesterId,atlas_terms_version:offer.termsVersion};
  for (const [k,v] of Object.entries(metadata)) {
    fields.set(`metadata[${k}]`,v);
    fields.set(`payment_intent_data[metadata][${k}]`,v);
  }
  const session = await client.request<Session>("checkout/sessions",fields,"xmas27-"+order.attempt);
  checkSession(session,order);
  let bound: Reservation;
  try {
    bound = await write(order,"bind",{session:session.id});
  } catch (error) {
    // Never expose an untracked Stripe URL. A lost DB response may still
    // mean bind committed, so the expiration webhook remains authoritative.
    await client.request(sessionPath(session.id)+"/expire",new URLSearchParams(),"expire-"+order.attempt);
    throw error;
  }
  const final = await campaign<Status>("status",id);
  if (bound.state !== "open" || !released() || !final.eligible || final.order?.attempt !== bound.attempt) {
    await reconcile(bound,true);
    throw unavailable();
  }
  return stripeCheckoutUrl(session.url);
}

export async function sweepDeals() {
  if (billingMode()==="off" || Date.now()<SALE_START || Date.now()>=SALE_END+3600000) return;
  const orders = await campaign<Reservation[]>("sweep",null);
  const results = await Promise.allSettled(orders.map(o=>reconcile(o,true)));
  if (results.some(r=>r.status==="rejected")) throw new Error("Unresolved FS27 sessions");
}
