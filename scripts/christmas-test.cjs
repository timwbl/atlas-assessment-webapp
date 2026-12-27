// Network-free integration tests. The production RPC receives no time override.
// PGlite runs the actual migration with clock_timestamp replaced only in this fixture.
const {PGlite}=require("@electric-sql/pglite");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {createHmac,randomUUID}=require("node:crypto");
const path=require("node:path");
const ts=require("typescript");
const db=new PGlite();
const read=f=>readFileSync(f,"utf8");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const origin="http://localhost:3000";
const env={ATLAS_BILLING_MODE:"test",ATLAS_BILLING_ORIGIN:origin,STRIPE_SECRET_KEY:"rk_test_fixture",
  ATLAS_PUBLIC_CONTACT_ADDRESS:"Test",SUPABASE_SECRET_KEY:"sb_secret_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",
  ATLAS_XMAS_FS27_ENABLED:"true",STRIPE_XMAS_FS27_PRICE_ID:"price_Fixture",STRIPE_XMAS_FS27_PMC:"pmc_Fixture"};
const modules={};
let time;
const clock=async iso=>{
  time=Date.parse(iso);
  await db.query("select set_config('test.clock',$1,false)",[new Date(time).toISOString()]);
};
const email=n=>"test"+n+"@example.invalid";
const auth=n=>({user:{id:id(n),email:email(n),email_confirmed_at:"2026-01-01"},
  profile:{id:id(n),role:n===9?"admin":"student"},token:"local"});
const server={supabaseConfig:()=>({url:"https://db.invalid"}),authenticateRequest:async req=>{
  const n=Number(req.headers.get("authorization"));return n?auth(n):null;
}};
function load(file) {
  if (modules[file]) return modules[file];
  if (file==="lib/serverAuth.ts") return server;
  const out=modules[file]={};
  const js=ts.transpileModule(read(file),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  function local(name) {
    if (name.startsWith("@/")) return load(name.slice(2)+".ts");
    if (name.startsWith(".")) return load(path.join(path.dirname(file),name)+".ts");
    return require(name);
  }
  class TestDate extends Date {constructor(...a){super(...(a.length?a:[time]));}static now(){return time;}}
  new Function("require","exports","fetch","process","Date",js)(local,out,network,{env},TestDate);
  return out;
}
const sql=async(q,p=[])=>(await db.query(q,p)).rows;
const rpc=async(op,uid=null,args={},live=false)=>(await sql("select public.atlas_xmas27_run($1,$2,$3,$4) as result",
  [op,live,uid,JSON.stringify(args)]))[0].result;
const sessions=new Map(), retries=new Map(), refunds=new Set();
let refuseExpiry=false, price=400;
async function network(url,init) {
  if (url==="https://db.invalid/rest/v1/rpc/atlas_xmas27_run") {
    assert.equal(init.headers.apikey,env.SUPABASE_SECRET_KEY);
    const {op,uid,args,production}=JSON.parse(init.body);
    try{return Response.json(await rpc(op,uid,args,production));}
    catch(e){console.error("RPC",op,e.message,e.where);throw e;}
  }
  assert(url.startsWith("https://api.stripe.com/v1/"));
  assert.equal(init.headers.Authorization,"Bearer rk_test_fixture");
  const target=new URL(url).pathname.slice(4);
  if (target==="prices/price_Fixture") return Response.json({unit_amount:price,active:true,currency:"chf",type:"one_time",livemode:false});
  if (target==="payment_method_configurations/pmc_Fixture") return Response.json({active:true,livemode:false,card:{available:true}});
  const k=init.headers["Idempotency-Key"];
  if (target==="checkout/sessions") {
    const fields=init.body;
    assert.equal(fields.get("line_items[0][price]"),"price_Fixture");
    assert.equal(fields.get("mode"),"payment");
    assert.equal(fields.get("payment_method_configuration"),"pmc_Fixture");
    assert(!fields.has("allow_promotion_codes"));
    assert(Number(fields.get("expires_at"))-Math.floor(time/1000)>=1800);
    if (retries.has(k)) {assert.equal(retries.get(k).body,fields.toString());return Response.json(retries.get(k).session);}
    const token="cs_test_"+randomUUID();
    const metadata=Object.fromEntries([...fields].filter(([n])=>n.startsWith("metadata[")).map(([n,v])=>[n.slice(9,-1),v]));
    const session={id:token,metadata,mode:"payment",currency:"chf",amount_total:400,status:"open",payment_status:"unpaid",
      url:"https://checkout.stripe.com/"+token,livemode:false,client_reference_id:fields.get("client_reference_id"),
      customer_email:fields.get("customer_email"),payment_intent:null};
    retries.set(k,{session,body:fields.toString()}); sessions.set(token,session);return Response.json(session);
  }
  if(target==="refunds") {
    assert(k);refunds.add(init.body.get("payment_intent"));
    return Response.json({status:"succeeded"});
  }
  const [, ,sid,action]=target.split("/"),session=sessions.get(sid);
  assert(session,"unexpected fixture call "+target);
  if (action==="expire") {
    if (refuseExpiry || session.status!=="open") return new Response(null,{status:400});
    session.status="expired";
  }
  return Response.json(session);
}
const route=load("app/api/billing/christmas/route.ts");
const admin=load("app/api/admin/christmas/route.ts");
const webhook=load("app/api/billing/webhook/route.ts");
const billing=load("lib/christmasBilling.ts");
const {offer,remaining,SALE_END,SALE_CAPACITY}=load("lib/christmasOffer.ts");
const req=(n,data,base=origin)=>new Request(origin+"/api/billing/christmas",{method:data?"POST":"GET",
  headers:{Authorization:String(n),Origin:base,"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});
const get=async n=>(await route.GET(req(n))).json();
const post=(n,data)=>route.POST(req(n,data));
const checkout=(n,changes={})=>post(n,{action:"checkout",...offer,email:email(n),accepted:true,test:true,...changes});
const open=async n=>{const res=await checkout(n);assert.equal(res.status,200,await res.clone().text());return sessions.get((await res.json()).url.split("/").pop());};
const rights=async n=>(await sql("select status from atlas_semester_orders where user_id=$1 and semester_id='FS2027'",[id(n)]))[0]?.status;
function pay(session) {
  const intent="pi_"+randomUUID();
  session.status="complete";session.payment_status="paid";
  session.payment_intent={id:intent,currency:"chf",amount_received:400,status:"succeeded",metadata:session.metadata,
    latest_charge:{id:"ch_"+randomUUID(),metadata:session.metadata,amount:400,amount_refunded:0,currency:"chf",paid:true,captured:true,refunded:false,payment_intent:intent}};
}
async function emit(type,object,created=Math.floor(time/1000),valid=true) {
  const payload=JSON.stringify({type,data:{object},created,livemode:false}),stamp=Math.floor(time/1000);
  const mac=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(stamp+"."+payload).digest("hex");
  const res=await webhook.POST(new Request(origin,{method:"POST",headers:{"stripe-signature":"t="+stamp+",v1="+(valid?mac:"bad")},body:payload}));
  return res.status;
}
const ok=s=>console.log("✓",s);
async function main() {
  await db.exec(`create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key,role text,close_circle boolean,atlas_plus_free boolean,study_year int);`);
  await db.exec(read("supabase/semester-billing.sql").split("commit;")[0]+"commit;");
  const migration=read("supabase/christmas-fs27.sql");
  await db.exec(migration);
  await db.exec(migration.replaceAll("clock_timestamp()","current_setting('test.clock')::timestamptz"));
  await db.exec("alter table atlas_xmas27 alter column created_at set default current_setting('test.clock')::timestamptz");
  await clock("2026-12-23T21:22:59Z");
  await db.exec(`insert into profiles select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
    case when n=9 then 'admin' else 'student' end,n=3,n=6,
    case when n=4 then 4 when n=5 then null when n=7 then 3 when n=2 then 1 else 2 end from generate_series(1,140)n;
    insert into auth.users select id,jsonb_build_object('atlas_study_settings',jsonb_build_object('studyYear','year'||study_year)),now() from profiles;
    insert into atlas_semester_orders(user_id,semester_id,livemode,checkout_expires_at,status)
      values ('${id(1)}','HS2026',false,now(),'paid'),('${id(8)}','FS2027',false,now(),'paid');`);
  assert.equal((await checkout(1)).status,404);
  const totals=async()=> (await (await admin.GET(req(9))).json());
  assert.match((await totals()).status,/noch nicht begonnen/);
  await clock("2026-12-23T21:23:00Z");
  assert.equal(remaining(time,false),"Noch 9 Tage");
  assert.equal(remaining(SALE_END-24*60*60*1000,false),"24 Std. 0 Min.");
  assert.equal(remaining(SALE_END-1,true),"0 h 1 min");
  assert.equal(remaining(SALE_END,true),"");
  assert.equal((await route.GET(req(0))).status,401);
  assert.equal((await checkout(0)).status,401);
  for (const n of [3,4,5,6,7,8,9]) {
    assert(!(await get(n)).available);assert.equal((await checkout(n)).status,409);
    assert.equal(await rpc("reserve",id(n)),null);
  }
  assert.equal((await admin.GET(req(1))).status,403);
  await db.exec("set role authenticated");
  await assert.rejects(rpc("admin",id(9)),/permission denied/);
  await assert.rejects(sql("select * from atlas_xmas27"),/permission denied/);
  await db.exec("reset role");
  price=500;assert.equal((await route.GET(req(1))).status,409);
  assert.match((await totals()).status,/nicht bestätigt/);price=400;
  env.ATLAS_XMAS_FS27_ENABLED="false";assert(!(await get(1)).available);
  assert.match((await totals()).status,/nicht freigeschaltet/);env.ATLAS_XMAS_FS27_ENABLED="true";
  assert.match((await totals()).status,/Vorverkauf aktiv/);
  assert.equal(sessions.size,0);
  assert.equal(SALE_CAPACITY,50);
  assert.equal((await totals()).remaining,SALE_CAPACITY);
  assert.equal((await sql("select count(*) as n from atlas_xmas27_prompts"))[0].n,0);
  ok("Geschützte Stripe-Prüfung ohne Checkout, Reservierung oder Einblendung");
  for(const invalid of [{priceRappen:1},{semesterId:"HS2026"},{email:email(2)},{accepted:false},{test:false}])
    assert.equal((await checkout(1,invalid)).status,400);
  assert((await get(1)).available && (await get(2)).available);
  ok("Start, Freigabe, Preis, Kontobindung, Direktaufrufe, Gast, Jahr 1–4, unbekannt, Close Circle, Admin, Freizugang, HS/FS, RLS");
  const claim=async n=>(await (await post(n,{action:"claim"})).json()).lease;
  const stale=await claim(16);
  await clock("2026-12-23T22:23:31+01:00");
  const fresh=await claim(16);assert(fresh && stale!==fresh);
  assert.equal((await (await post(16,{action:"seen",lease:stale})).json()).ok,false);
  assert.equal((await (await post(16,{action:"seen",lease:fresh})).json()).ok,true);
  let lease=await claim(1);assert(lease);
  await post(1,{action:"yield",lease});
  assert((await get(1)).automatic);
  for(const day of [24,26,28]) {
    await clock(`2026-12-${day}T12:00:00+01:00`);
    const leases=(await Promise.all(Array.from({length:8},()=>claim(1)))).filter(Boolean);
    assert.equal(leases.length,1);
    lease=leases[0];
    for(let k=0;k<2;k++) assert.equal((await (await post(1,{action:"seen",lease})).json()).ok,true);
    assert.equal(await claim(1),null);
  }
  await clock("2026-12-29T00:00:00+01:00");
  assert(!(await get(1)).automatic && (await get(1)).available);
  assert.equal((await sql("select cardinality(days) n from atlas_xmas27_prompts where account=$1",[id(1)]))[0].n,3);
  ok("Unsichtbare Freigabe, 8 parallele Ansprüche je Tag, 3 sichtbare Tage mit Lücken, Wiederholung, vierter Besuch, manuelle Verfügbarkeit");
  const [s,dup]=await Promise.all([open(1),open(1)]);
  assert.equal(s.id,dup.id); assert.equal(sessions.size,1);
  assert.equal(await rights(1),undefined);
  assert.equal((await get(1)).receipt,undefined);
  refuseExpiry=true;
  assert.equal((await post(1,{action:"cancel",attempt:s.metadata.atlas_attempt_id})).status,503);
  assert.equal((await rpc("admin",id(9))).reserved,1);
  refuseExpiry=false; await post(1,{action:"cancel",attempt:s.metadata.atlas_attempt_id});
  assert.equal(s.status,"expired");assert.equal((await rpc("admin",id(9))).reserved,0);
  const paid=await open(1);
  assert.equal((await post(1,{action:"cancel",attempt:s.metadata.atlas_attempt_id})).status,200);
  assert.equal(paid.status,"open");
  assert.notEqual(paid.id,s.id);pay(paid);
  assert.equal(await emit("checkout.session.completed",paid,undefined,false),400);
  assert.equal(await rights(1),undefined);
  assert.equal(await emit("checkout.session.completed",paid),200);
  assert.equal(await emit("checkout.session.completed",paid),200);
  assert.equal(await emit("checkout.session.expired",s),200);
  assert.equal(await rights(1),"paid");
  const notification=await sql("select account from atlas_xmas27_changes where account=$1",[id(1)]);
  assert.equal(notification.length,1);
  assert.equal((await get(1)).receipt,"paid");assert(!(await get(1)).available);
  assert.equal((await checkout(1)).status,409);
  const charge=paid.payment_intent.latest_charge;charge.amount_refunded=100;
  await emit("charge.refunded",charge);
  assert.equal(await rights(1),"paid");
  charge.amount_refunded=400;charge.refunded=true;
  await emit("charge.refunded",charge); await emit("payment_intent.succeeded",paid.payment_intent);
  assert.equal(await rights(1),"refunded");
  assert.deepEqual(await rpc("admin",id(9)),{reserved:0,sold:1,remaining:49,gross:400,refunds:400});
  assert.equal((await sql("select status from atlas_semester_orders where semester_id='HS2026'"))[0].status,"paid");
  ok("Doppelklick, Rückkehr ohne Zahlung, Abbruch mit/ohne Stripe-Bestätigung, Signatur, Wiederholungen, Teil- und Vollerstattung, HS unverändert");
  const revoked=await open(17);
  await db.exec("update profiles set close_circle=true where id='"+id(17)+"'");
  pay(revoked);
  assert.equal(await emit("payment_intent.succeeded",revoked.payment_intent),200);
  assert.equal(await rights(17),undefined);assert(refunds.has(revoked.payment_intent.id));
  const asyncSession=await open(2);asyncSession.status="complete";
  await emit("checkout.session.completed",asyncSession);
  assert.equal((await get(2)).receipt,"processing");assert.equal(await rights(2),undefined);
  pay(asyncSession);await emit("checkout.session.async_payment_succeeded",asyncSession);assert.equal(await rights(2),"paid");
  const failed=await open(10);failed.status="complete";await emit("checkout.session.async_payment_failed",failed);
  assert.equal((await rpc("admin",id(9))).reserved,0);
  pay(failed);
  await emit("payment_intent.succeeded",failed.payment_intent);
  assert(refunds.has(failed.payment_intent.id));assert.equal(await rights(10),undefined);
  const bad=await open(11);pay(bad);bad.amount_total=500;
  assert.equal(await emit("checkout.session.completed",bad),503);assert.equal(await rights(11),undefined);
  bad.amount_total=400; bad.payment_intent.latest_charge.refunded=true;bad.payment_intent.latest_charge.amount_refunded=400;
  await emit("charge.refunded",bad.payment_intent.latest_charge);await emit("checkout.session.completed",bad);
  assert.equal(await rights(11),"refunded");
  ok("Offene Zahlung, asynchroner Erfolg/Fehler, Betrag manipuliert, Erstattung vor Erfolgsereignis");
  const expired=await open(12);
  await clock("2026-12-31T23:58:00+01:00");await billing.sweepDeals();assert.equal(expired.status,"expired");
  const delayed=await open(12), late=await open(13), unpaid=await open(14);
  assert.equal(remaining(SALE_END-61000,false),"0 Std. 2 Min.");
  await clock("2026-12-31T23:59:59+01:00");
  assert.equal(await emit("payment_intent.succeeded",{id:"pi_early",status:"succeeded",metadata:delayed.metadata}),503);
  pay(delayed);
  await clock("2027-01-01T00:00:00+01:00");
  assert.match((await totals()).status,/beendet/);
  pay(late);
  assert.equal((await checkout(15)).status,404);
  assert.equal(await rpc("reserve",id(15)),null);
  assert(!(await get(15)).available);
  await billing.sweepDeals();assert.equal(unpaid.status,"expired"); assert.equal(await rights(12),undefined);
  await emit("checkout.session.completed",delayed);
  assert.equal(await emit("payment_intent.succeeded",delayed.payment_intent,SALE_END/1000-1),200);
  assert.equal(await rights(12),"paid");
  assert.equal((await get(12)).receipt,"paid");
  assert.equal(offer.startsAt,Date.parse("2027-01-31T23:00Z"));
  assert.equal(offer.accessEndsAt,Date.parse("2027-08-31T22:00Z"));
  await emit("payment_intent.succeeded",late.payment_intent);
  await emit("payment_intent.succeeded",late.payment_intent);
  assert.equal(await rights(13),undefined);assert.equal(refunds.size,3);
  ok("Zürcher Mitternacht, Ablauf, Session-Schliessung, verspäteter Webhook und Rückzahlung nach Frist");
  await clock("2026-12-30T13:56:00Z");
  for(let i=20;i<65;i++){const session=await open(i);pay(session);assert.equal(await emit("checkout.session.completed",session),200);}
  assert.equal((await totals()).sold,49);
  // Upgrade an existing ledger, including a pending checkout and refunded orders.
  const pending=await open(65);
  await db.exec("alter table atlas_xmas27 drop constraint atlas_xmas27_slot_check, add constraint atlas_xmas27_slot_check check(slot between 1 and 75)");
  await db.exec(migration.replaceAll("clock_timestamp()","current_setting('test.clock')::timestamptz"));
  assert.equal((await totals()).remaining,0);
  assert.equal((await totals()).sold,49);
  assert.equal((await get(139)).closed,false);
  assert.equal((await checkout(139)).status,409);
  assert.equal((await open(65)).id,pending.id);
  await assert.rejects(sql("insert into atlas_xmas27(account,live,slot,expires_at) values($1,false,51,now())",[id(139)]),/atlas_xmas27_slot_check/);
  await post(65,{action:"cancel",attempt:pending.metadata.atlas_attempt_id});
  assert.equal((await totals()).remaining,1);
  ok("Bestehende Bestellungen und Checkout übernommen, Platz 51 gesperrt, letzter Platz nach Abbruch wieder frei");
  const race=await Promise.all(Array.from({length:32},(_,i)=>checkout(i+90)));
  assert.equal(race.filter(r=>r.status===200).length,1);
  assert.equal(race.filter(r=>r.status===409).length,31);
  assert.equal((await totals()).reserved,1);
  assert.match((await totals()).status,/reserviert/);
  const winner=sessions.get((await race.find(r=>r.status===200).json()).url.split("/").pop());
  pay(winner);await emit("checkout.session.completed",winner);
  assert.deepEqual(await totals(),{sold:50,remaining:0,gross:20000,refunds:800,reserved:0,test:true,status:"Ausverkauft."});
  assert.equal((await checkout(139)).status,409);
  assert(!(await get(139)).available);assert.equal((await get(139)).closed,true);
  assert.equal((await rpc("admin",id(9),{},true)).sold,0);
  assert.equal((await rpc("admin",id(9),{},true)).remaining,50);
  await db.exec("delete from atlas_xmas27_changes where account='00000000-0000-0000-0000-000000000000'");
  await db.exec(migration.replaceAll("clock_timestamp()","current_setting('test.clock')::timestamptz"));
  assert.equal((await get(139)).closed,true);
  ok("49 Verkäufe + 32 parallele HTTP-Anfragen → 1 Platz, 50 Verkäufe, CHF 200 brutto, ausverkauft, Test/Live getrennt");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.close());
