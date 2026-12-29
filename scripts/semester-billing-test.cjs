const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const { NextRequest } = require("next/server");

const env = {};
function load(path, modules = {}, globals = {}) {
  const module = { exports: {} };
  const { outputText } = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  vm.runInNewContext(outputText, {
    module, exports: module.exports, require: (id) => modules[id] || require(id),
    process: { env }, URL, URLSearchParams, Headers, Request, Response, AbortSignal, Buffer, ...globals
  });
  return module.exports;
}

async function main() {
  const legal = load("lib/legal.ts");
  assert.equal(legal.CONTACT_EMAIL, "support@atlas-app.ch");
  const calendar = load("lib/semesterBilling.ts", { "./legal": legal });
  const semesters = [
    ["2027-01-31T22:59:59Z", "HS2026", ["HS2026"]],
    ["2027-01-31T23:00:00Z", "FS2027", ["FS2027"]],
    ["2027-07-31T21:59:59Z", "FS2027", ["FS2027"]],
    ["2027-07-31T22:00:00Z", "HS2027", ["HS2027", "FS2027"]],
    ["2027-08-31T21:59:59Z", "HS2027", ["HS2027", "FS2027"]],
    ["2027-08-31T22:00:00Z", "HS2027", ["HS2027"]]
  ];
  for (const [instant, id, acceptedIds] of semesters) {
    const semester = calendar.academicSemester(new Date(instant));
    assert.equal(semester.id, id);
    assert.deepEqual(Array.from(semester.acceptedIds), acceptedIds);
  }
  assert.equal(calendar.academicSemester(new Date("2027-02-01")).accessEndsAt, Date.parse("2027-08-31T22:00:00Z"));
  assert.equal(calendar.SEMESTER_PRICE_RAPPEN, 500);
  assert.equal(calendar.billingMode(), "off");
  const member = load("lib/memberAccess.ts");
  let entitlementReads = 0;
  let paid = false;
  const auth = { user: { id: "student", email:"test@example.com", email_confirmed_at:"2026-01-01" }, profile: { role: "student", close_circle: false }, token: "valid" };
  let approved = false;
  const server = {
    medicineIdentity: async request => !!(await server.authenticateRequest(request)),
    canAccessAltfragen: async () => approved,
    authenticateRequest: async (request) => request.headers.get("authorization") === "Bearer valid" ? auth : null,
    supabaseConfig: () => ({ url: "https://supabase.example" }),
    supabaseServerRestRequest: async () => {
      entitlementReads += 1;
      return paid ? [{ status: "paid" }] : [];
    }
  };
  const access = load("lib/semesterAccess.ts", {
    "./memberAccess": member, "./semesterBilling": calendar, "./serverAuth": server
  });
  assert.equal(await access.getSemesterAccess(auth), "included");
  assert.equal(entitlementReads, 0);

  const { middleware } = load("middleware.ts", {
    "./lib/memberAccess": member, "./lib/semesterBilling": calendar, "./lib/semesterAccess": access,
    "./lib/serverAuth": server,
    "./lib/maintenance": { getMaintenanceStatus: async () => ({ enabled: false }) }
  });
  const request = (path, signedIn = false) => new NextRequest(`https://atlas.example${path}`, {
    headers: signedIn ? { cookie: `${member.MEMBER_SESSION_COOKIE}=valid` } : {}
  });
  assert.equal((await middleware(request("/downloads"))).status, 200);
  env.ATLAS_BILLING_MODE = "test";
  env.NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL = "true";
  const guest = await middleware(request("/downloads?topic=1"));
  assert.equal(guest.status, 307);
  assert.equal(new URL(guest.headers.get("location")).searchParams.get("returnTo"), "/downloads?topic=1");
  assert.equal((await middleware(request("/assessments/sample.json"))).status, 401);
  assert.equal((await middleware(request("/api/assessments/full", true))).status, 402);
  assert.equal((await middleware(request("/abo"))).status, 200);
  assert.equal((await middleware(request("/api/billing/webhook"))).status, 200);
  auth.profile.close_circle = true;
  const readsBefore = entitlementReads;
  assert.equal((await middleware(request("/downloads", true))).status, 200);
  assert.equal(entitlementReads, readsBefore);
  auth.profile.close_circle = false;
  paid = true;
  assert.equal((await middleware(request("/downloads", true))).status, 200);
  const requestApproval = () => new NextRequest("https://atlas.example/api/altfragen/requests", {
    method: "POST", headers: { authorization: "Bearer valid" }
  });
  env.ATLAS_PLUS_PREVIEW = "true";
  paid = false;
  for (const path of ["/", "/altfragen", "/train", "/api/assessments/summaries"])
    assert.equal((await middleware(request(path, true))).status, 200);
  for (const path of ["/api/assessments/full", "/api/altfragen/kataloge", "/assessments/sample.json"])
    assert.equal((await middleware(request(path, true))).status, 402);
  assert.equal((await middleware(requestApproval())).status, 402);
  // A grant covers practice without an order. Approval remains a separate decision.
  const beforeGrant = entitlementReads;
  auth.profile.atlas_plus_free = true;
  assert.equal(await access.getSemesterAccess(auth), "granted");
  assert.equal((await middleware(request("/api/assessments/full", true))).status, 200);
  assert.equal((await middleware(requestApproval())).status, 200);
  assert.equal((await middleware(request("/api/altfragen/kataloge", true))).status, 403);
  assert.equal((await middleware(request("/assessments/sample.json", true))).status, 403);
  approved = true;
  assert.equal((await middleware(request("/api/altfragen/kataloge", true))).status, 200);
  assert.equal(entitlementReads, beforeGrant);
  auth.profile.atlas_plus_free = false;
  assert.equal((await middleware(request("/api/assessments/full", true))).status, 402);
  assert.equal((await middleware(request("/api/altfragen/kataloge", true))).status, 402);
  approved = false;
  paid = true;
  auth.profile.atlas_plus_free = true;
  assert.equal(await access.getSemesterAccess(auth), "granted");
  auth.profile.atlas_plus_free = false;
  assert.equal(await access.getSemesterAccess(auth), "paid", "revoking a grant preserves paid access");
  assert.equal((await middleware(requestApproval())).status, 200);
  assert.equal((await middleware(request("/api/altfragen/kataloge", true))).status, 403);
  assert.equal((await middleware(request("/api/assessments/full", true))).headers.get("x-middleware-request-x-atlas-practice-only"), "1");
  approved = true;
  assert.equal((await middleware(request("/api/altfragen/kataloge", true))).status, 200);
  paid = false;
  approved = false;
  auth.profile.close_circle = true;
  assert.equal((await middleware(request("/assessments/sample.json", true))).status, 200);
  assert.equal((await middleware(request("/api/assessments/full", true))).status, 200);
  delete env.ATLAS_PLUS_PREVIEW;
  auth.profile.close_circle = false;
  paid = true;

  env.STRIPE_SECRET_KEY = "sk_test_example";
  env.STRIPE_WEBHOOK_SECRET = "whsec_example";
  env.SUPABASE_SECRET_KEY = "sb_secret_example";
  env.ATLAS_BILLING_ORIGIN = "http://localhost:3000";
  let order;
  let stripePosts = 0;
  const idempotencyKeys = [];
  const stripe = load("lib/stripeSemesterCheckout.ts", {
    "./semesterBilling": calendar, "./serverAuth": server, "./legal": legal
  }, {
    fetch: async (url, init) => {
      if (url.startsWith("https://api.stripe.com/v1/checkout/sessions")) {
        if (!init.body) return Response.json({status:"open",customer_email:auth.user.email,amount_total:500,currency:"chf",url:"https://checkout.stripe.com/test",metadata:{atlas_terms_version:legal.TERMS_VERSION}});
        stripePosts += 1;
        assert.equal(init.body.get("payment_intent_data[receipt_email]"), auth.user.email);
        assert.equal(init.body.get("customer_email"), auth.user.email);
        assert.ok(init.body.get("payment_intent_data[description]").endsWith(legal.CONTACT_EMAIL));
        assert.equal(init.body.get("metadata[atlas_terms_version]"), legal.TERMS_VERSION);
        assert.equal(init.body.get("payment_intent_data[metadata][atlas_terms_version]"), legal.TERMS_VERSION);
        assert.equal(init.body.get("line_items[0][price_data][unit_amount]"), "500");
        assert.equal(init.body.get("line_items[0][price_data][currency]"), "chf");
        assert.equal(init.body.get("mode"), "payment");
        assert.equal(init.body.get("allowed_payment_method_types[0]"), "card");
        assert.equal(init.body.has("payment_method_types[0]"), false);
        assert.equal(init.body.get("branding_settings[display_name]"), "ATLAS");
        assert.equal(init.body.get("branding_settings[icon][url]"), "https://atlas-app.ch/icons/atlas-192.png");
        assert.match(init.body.get("custom_text[submit][message]"), /Zugang bis und mit/);
        idempotencyKeys.push(init.headers["Idempotency-Key"]);
        return Response.json({ id: "cs_test_fixture", url: "https://checkout.stripe.com/test" });
      }
      if (url.startsWith("https://api.stripe.com/v1/payment_intents/")) {
        return Response.json({ metadata: {
          atlas_user_id: "student", atlas_semester_id: calendar.academicSemester().id, atlas_attempt_id: "attempt"
        } });
      }
      assert.match(url, /^https:\/\/supabase.example\/rest\/v1\/atlas_semester_orders/);
      assert.equal(init.headers.apikey, "sb_secret_example");
      if (init.method === "POST") {
        order ||= { ...JSON.parse(init.body), attempt_id: "attempt", status: "pending" };
        assert.equal(init.headers.Prefer, "resolution=ignore-duplicates,return=minimal");
        return new Response(null, { status: 201 });
      }
      if (init.method === "PATCH") {
        const changes = JSON.parse(init.body);
        const statusFilter = new URL(url).searchParams.get("status");
        if (statusFilter === "eq.pending" && order.status !== "pending") return Response.json([]);
        Object.assign(order, changes);
      }
      return Response.json(order ? [order] : []);
    }
  });
  assert.deepEqual(await Promise.all([stripe.createSemesterCheckout("student", auth.user.email, calendar.academicSemester().id), stripe.createSemesterCheckout("student", auth.user.email, calendar.academicSemester().id)]),
    ["https://checkout.stripe.com/test", "https://checkout.stripe.com/test"]);
  assert.equal(stripePosts, 2);
  assert.deepEqual(idempotencyKeys, ["atlas-semester-attempt", "atlas-semester-attempt"]);

  const checkoutRoute = load("app/api/billing/checkout/route.ts", {
    "@/lib/serverAuth": server, "@/lib/semesterBilling": calendar,
    "@/lib/semesterAccess": access, "@/lib/stripeSemesterCheckout": stripe
  });
  const authorized = new Request("http://localhost", { method: "POST", headers: { Authorization: "Bearer valid" } });
  auth.profile.close_circle = true;
  paid = false;
  assert.equal((await checkoutRoute.POST(authorized)).status, 409);
  assert.equal(stripePosts, 2, "Close Circle must not trigger Stripe Checkout");
  auth.profile.close_circle = false;
  const statusRoute = load("app/api/billing/status/route.ts", {
    "@/lib/serverAuth": server, "@/lib/semesterBilling": calendar, "@/lib/semesterAccess": access, "@/lib/legal": legal
  });
  auth.profile.atlas_plus_free = true;
  assert.equal((await (await statusRoute.GET(authorized)).json()).access, "granted");
  assert.equal((await checkoutRoute.POST(authorized)).status, 409);
  assert.equal(stripePosts, 2, "free grants must not trigger Stripe Checkout");
  auth.profile.atlas_plus_free = false;
  const offer = await (await statusRoute.GET(authorized)).json();
  assert.equal(offer.receiptEmail, auth.user.email);
  assert.equal(offer.termsVersion, legal.TERMS_VERSION);
  assert.equal(offer.access, "payment_required");
  const submit = (extra) => checkoutRoute.POST(new Request("http://localhost", {
    method: "POST", headers: { Authorization:"Bearer valid", "Content-Type":"application/json" },
    body: JSON.stringify({...offer, accepted:true, ...extra})
  }));
  assert.equal((await checkoutRoute.POST(new Request("http://localhost"))).status, 401);
  assert.equal((await checkoutRoute.POST(authorized)).status, 400);
  assert.equal((await submit({accepted:false})).status, 400);
  for (const invalid of [{termsVersion:"old"},{semesterId:"HS2020"},{accessEndsAt:1},{priceRappen:1},
      {receiptEmail:"unconfirmed@example.com"},{test:false}]) assert.equal((await submit(invalid)).status,409);
  const confirmed = auth.user.email_confirmed_at;
  delete auth.user.email_confirmed_at;
  assert.equal((await submit({})).status,403);
  auth.user.email_confirmed_at = confirmed;
  assert.equal((await submit({})).status,200);
  assert.equal(stripePosts, 2, "An identical checkout must reuse the existing session");
  env.ATLAS_BILLING_MODE = "off";
  assert.equal((await checkoutRoute.POST(authorized)).status, 404);
  env.ATLAS_BILLING_MODE = "test";

  const payload = JSON.stringify({
    livemode: false, type: "checkout.session.completed", data: { object: {
      mode: "payment", status: "complete", payment_status: "paid", amount_total: 500, currency: "chf",
      payment_intent: "pi_fixture", metadata: {
        atlas_user_id: "student", atlas_semester_id: calendar.academicSemester().id, atlas_attempt_id: "attempt"
      }
    } }
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", env.STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${payload}`).digest("hex");
  const header = `t=${timestamp},v1=${digest}`;
  assert.throws(() => stripe.readStripeEvent(payload + " ", header), /Signatur/);
  assert.throws(() => stripe.readStripeEvent(payload, `t=${timestamp - 600},v1=${digest}`), /Signatur/);
  const event = stripe.readStripeEvent(payload, header);
  await assert.rejects(() => stripe.applyStripeEvent({ ...event, livemode: true }), /Stripe-Modus/);
  for (const type of ["checkout.session.completed","checkout.session.async_payment_succeeded","charge.refunded"]) {
    await stripe.applyStripeEvent({...event,type,data:{object:{...event.data.object,
      metadata:{...event.data.object.metadata,atlas_purpose:"atlas_support"}}}});
    assert.equal(order.status, "pending", "Support must not buy or reverse semester access");
  }
  await stripe.applyStripeEvent(event);
  await stripe.applyStripeEvent(event);
  assert.equal(order.status, "paid");
  await stripe.applyStripeEvent({ livemode: false, type: "charge.refunded", data: {
    object: { refunded: true, currency: "chf", amount: 500, amount_refunded: 500, payment_intent: "pi_fixture" }
  } });
  await stripe.applyStripeEvent(event);
  assert.equal(order.status, "refunded", "late duplicate must not restore a refunded entitlement");
  // Simulated Stripe responses. Never use an actual key here.
  const amounts = load("lib/supportAmount.ts");
  for (const [value,expected] of [["0.50",50],["2",200],[" 3,75 ",375],["1.1",110],["0,49",null],
    ["1e3",null],["-2",null],["1.555",null],["1000000",null],["",null]]) {
    assert.equal(amounts.parseSupportAmount(value),expected);
  }
  env.ATLAS_BILLING_MODE = "off";
  env.NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL = "false";
  env.STRIPE_SECRET_KEY = "rk_live_fixture";
  const keys = [];
  const session = {
    id:"cs_live_123456789012345", livemode:true, status:"open", payment_status:"unpaid",
    customer_email:auth.user.email, amount_total:375, currency:"chf",mode:"payment",
    metadata:{atlas_purpose:"atlas_support"},url:"https://checkout.stripe.com/c/pay/fixture"
  };
  const support = load("app/api/support/checkout/route.ts", {
    "@/lib/serverAuth":server, "@/lib/legal":legal, "@/lib/supportAmount":amounts
  },{fetch:async(url,init)=>{
    assert.match(url,/^https:\/\/api.stripe.com\/v1\/checkout\/sessions/);
    if(init.body){
      assert.equal(init.body.get("payment_intent_data[receipt_email]"),auth.user.email);
      assert.ok(init.body.get("payment_intent_data[description]").endsWith(legal.CONTACT_EMAIL));
      assert.equal(init.body.get("line_items[0][price_data][unit_amount]"),"375");
      assert.equal(init.body.get("mode"),"payment");
      assert.equal(init.body.get("metadata[atlas_purpose]"),"atlas_support");
      assert.equal(init.body.get("payment_intent_data[metadata][atlas_purpose]"),"atlas_support");
      assert.equal(init.body.has("metadata[atlas_semester_id]"),false);
      assert.equal(init.body.has("metadata[atlas_user_id]"),false);
      keys.push(init.headers["Idempotency-Key"]);
    }
    return Response.json(session);
  }});
  const donate = (data,origin="https://atlas-app.ch",authHeader="Bearer valid")=>support.POST(new Request("https://atlas-app.ch/api/support/checkout",{
    method:"POST",body:JSON.stringify(data),headers:{Origin:origin,Authorization:authHeader,"Content-Type":"application/json"}
  }));
  const input={amount:375,attempt:"e3fc1c03-13b6-47e7-8901-b5ca261ffc96"};
  assert.equal((await donate(input,"https://untrusted.example")).status,503);
  assert.equal((await donate(input,undefined,"")).status,401);
  for (const amount of [null,0,49,"375",50.5,-3,1e8]) assert.equal((await donate({...input,amount})).status,400);
  assert.equal(keys.length,0);
  assert.equal((await donate(input)).status,200);
  assert.equal((await donate(input)).status,200);
  assert.equal(keys[0],keys[1]);
  assert.equal(calendar.semesterAccessRequired(),false);
  assert.equal((await checkoutRoute.POST(authorized)).status,404);
  const check = () => donate({sessionId:session.id});
  assert.deepEqual(await (await check()).json(),{paid:false});
  session.status="complete";session.payment_status="paid";
  assert.deepEqual(await (await check()).json(),{paid:true,amount:375});
  session.customer_email="another@example.com";
  assert.equal((await check()).status,404);
  session.customer_email=auth.user.email;session.metadata.atlas_purpose="semester";
  assert.equal((await check()).status,404);
  env.ATLAS_SUPPORT_ENABLED="false";
  assert.equal((await donate(input)).status,503);
  console.log("Semester boundaries, Close Circle, signatures, refunds, independent support checkout and amount checks passed.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
