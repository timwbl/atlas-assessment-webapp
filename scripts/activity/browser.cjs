// Use with a local build compiled against http://127.0.0.1:47961 and dummy keys.
const { launchBrowser } = require("../test-browser.cjs");
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {buildFixture,snapshot}=require("./fixture.cjs");
const {admin,id}=require("./db.cjs");
const out=path.resolve(process.env.ACTIVITY_OUTPUT||"../outputs/ATLAS-Activity");
const origin="http://127.0.0.1:47960";
const commands=process.argv.slice(2);
const quick=commands.includes("--quick");
const runAxe=commands.includes("--axe");
let browser;
async function main(){
 const {db,call,report,size,as}=await buildFixture();
 let deny=false,hideMeasurement=false,extraFeed=false;
 fs.mkdirSync(out,{recursive:true});
 console.log(size);
 const useWebkit=commands.includes("--webkit");
 browser=await launchBrowser(useWebkit ? "webkit" : "chromium", { headless: true });
 const context=await browser.newContext({viewport:{width:1512,height:1241},deviceScaleFactor:1,locale:"de-CH",
   timezoneId:"Europe/Zurich",colorScheme:"light",reducedMotion:"reduce",serviceWorkers:"block"});
 const page=await context.newPage();
 const errors=[],rpc=[],issues=[];
 await page.addInitScript(({admin})=>{
   localStorage.setItem("atlas-supabase-session-v1",JSON.stringify({user:{id:admin,email:"admin@example.invalid"},access_token:"fixture-admin"}));
 },{admin});
 page.setDefaultTimeout(15000);
 page.on("pageerror",e=>{errors.push(e.message);console.log("pageerror",e.message.slice(0,330))});
 page.on("console",msg=>{if(msg.type()==="error")console.log("console",msg.text().slice(0,210))});
 await page.route("**/*",async route=>{
  const req=route.request(), url=new URL(req.url()),p=url.pathname;
  const respond=async(value,code=200)=>route.fulfill({status:code,json:value,headers:{"access-control-allow-origin":origin,"access-control-allow-headers":"authorization, apikey, content-type, prefer, range, accept, x-client-info","access-control-allow-methods":"GET, POST, PATCH, DELETE, OPTIONS"}});
  if (![origin,"http://127.0.0.1:47961"].includes(url.origin)) {
    console.log("blocked remote host",url.hostname);return route.abort();
  }
  if(req.method()==="OPTIONS")return respond({});
  if(p==="/api/admin/access")return respond({authenticated:true,editorial:false});
  if(p==="/api/maintenance/member")return respond({role:"admin",priority:true,closeCircle:false});
  if(p==="/api/admin/profile-preview"){
    const time=Date.now();
    return respond({targetId:req.postDataJSON().personId,openedAt:time,expiresAt:time+60000,
      name:"Alina Berger",settings:null,variant:"standard",access:"included",supporter:false,pastAccess:false,lastSyncAt:null,learning:null});
  }
  if(p==="/api/admin/christmas")return respond(null);
  if(p==="/api/assessments/counts")return respond({exercises:200,pastExams:20,questions:4312});
  if(p==="/auth/v1/user")return respond({id:admin,email:"admin@example.invalid"});
  if(p==="/rest/v1/profiles")return respond([{id:admin,email:"admin@example.invalid",role:"admin",display_name:"Administration",study_year:2}]);
  if(p.startsWith("/rest/v1/rpc/")){
    const fn=p.split("/").pop();
    const args=req.postDataJSON()||{};
    rpc.push([fn,args.view_name]);
    if(fn==="atlas_download_history")return respond({events:[],total:0,pageSize:5});
    if(!["atlas_admin_overview","atlas_admin_activity","atlas_activity_directory","atlas_admin_person","atlas_activity_test_account","atlas_admin_people"].includes(fn)) {
      console.log("Unexpected RPC",fn);return respond({},405);
    }
    try{
      if(deny && fn==="atlas_admin_activity")return respond({message:"Admin account required"},403);
      if(hideMeasurement && fn==="atlas_admin_activity")return respond({coverage:null,now:snapshot,since:null});
      if(req.headers().authorization!=="Bearer fixture-admin") return respond({},401);
      const r=fn==="atlas_admin_activity"?await report(args.view_name,args.params):
        await call(fn,Object.values(args).map(x=>x && typeof x==="object"?JSON.stringify(x):x));
      if(extraFeed && args.view_name==="live") {
        const first=r.feed.items[0];
        r.feed.items.unshift({...first,id:"new-entry",name:"Daria Beispiel"});
      }
      return respond(r);
    }catch(err){console.log("RPC ERROR",fn,err.message,err.where?.slice(-540));errors.push(fn);return respond({},500)}
  }
  if(url.origin!==origin)return respond([]);
  return route.continue();
 });
 const wait=async()=>{await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(220)};
 const audit=async name=>{
   if (!runAxe) return;
   if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:require.resolve("axe-core/axe.min.js")});
   const findings=await page.evaluate(async()=>(await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}})).violations.map(({id,nodes})=>({id,items:nodes.length,examples:nodes.slice(0,2).map(n=>n.html.slice(0,180)+" "+n.failureSummary.slice(0,350))})));
   console.log("axe",name,JSON.stringify(findings));if(findings.length)issues.push([name,findings]);
 };
 const shot=async(name,fullPage=false)=>{
   await page.mouse.move(1,1);await wait();
   if (!name.includes("komplett"))await audit(name);
   const measures=await page.evaluate(()=>({w:document.documentElement.scrollWidth,v:window.innerWidth,h:document.body.scrollHeight,
    overflow:[...document.querySelectorAll('main *')].filter(el=>el.clientWidth>0 && el.scrollWidth>el.clientWidth+3 && !["auto","scroll","hidden","clip"].includes(getComputedStyle(el).overflowX)).slice(0,10).map(el=>[el.tagName,el.className,el.clientWidth,el.scrollWidth])}));
   console.log("capture",name,measures);
   assert.ok(measures.w<=measures.v+1,"viewport overflow: "+name);
   await page.screenshot({path:path.join(out,(useWebkit?"WebKit-":"")+name+".png"),fullPage,animations:"disabled"});
 };
 const click=(name,exact=true)=>page.getByRole("button",{name,exact}).first().click();
 const tab=async name=>{
    const short={"Live-Aktivität":"Live","Nutzungsverlauf":"Verlauf","Nutzerverwaltung":"Konten"};
    await page.getByRole("navigation",{name:"Nutzerbereiche"}).getByRole("button",{
      name:page.viewportSize().width<=580?short[name]||name:name,exact:true
    }).click();
 };
 const exists=text=>page.getByText(text,{exact:false}).first().waitFor({state:"visible"});
 const escape=async()=>{await page.keyboard.press("Escape");await page.waitForTimeout(300)};
 await page.goto(origin+"/admin#users",{waitUntil:"domcontentloaded",timeout:90000});
 await exists("Spitze 38");
 const marker=page.getByRole("button",{name:/Spitze 38/});
 assert.match(await marker.innerText(),/19:42.*19:46/);
 await page.getByLabel("Vorzeitraum").check();
 await page.mouse.move(1,1);
 await shot("Uebersicht");await shot("Uebersicht-komplett",true);
 await marker.click();
 await exists("38 Personen");
 await shot("Spitze");
 if(!quick){
   const drill=page.getByRole("dialog").first();
   await drill.getByRole("button",{name:"Weiter"}).click();
   await exists("Seite 2 von 2");
   await drill.getByRole("button",{name:"Zurück"}).click();
   await exists("Seite 1 von 2");
   await drill.getByRole("button",{name:/Alina Berger/}).first().click();
   await exists("Aktivitätskalender");
   await escape();await exists("38 Personen");
 }
 await escape();
 await tab("Live-Aktivität");
 await exists("jetzt aktiv");
 await page.mouse.move(1,1);
 await page.setViewportSize({width:1512,height:1330});
 await shot("Live");
 await page.setViewportSize({width:1512,height:1060});
 await page.getByRole("button",{name:/Alina Berger/}).first().click();
 await exists("Aktivitätskalender");
 await page.getByRole("dialog").getByLabel("Zeitraum").selectOption("month");
 await exists("Aktivitätskalender");
 await exists("Lernverlauf");
 await page.mouse.move(1,1);
 await shot("Profil");
 if(!quick) {
   const histogram=page.getByRole("group",{name:"Lernverlauf nach Uhrzeit filtern"});
   await histogram.getByRole("button").nth(13).focus();await page.keyboard.press("ArrowRight");
   await page.keyboard.press("Enter");await exists("Ereignisse in dieser Stunde");
   await page.getByRole("button",{name:/14:00–15:00 Uhr/}).first().click();await exists("Lernverlauf");
   const more=page.getByRole("dialog").getByRole("button",{name:"Weiter"});
   await more.click();await exists("Seite 2");
   await page.getByRole("dialog").getByRole("button",{name:"Zurück"}).click();
   await exists("Seite 1");
 }
 await page.getByRole("dialog").getByText("Lernverlauf",{exact:true}).scrollIntoViewIfNeeded();
 await page.locator(".atlas-dialog-panel").evaluate(e=>e.scrollTop=Math.max(0,e.querySelector("h3:last-of-type")?.offsetTop || 0));
 await page.getByRole("dialog").getByText("Lernverlauf",{exact:true}).evaluate(e=>e.parentElement.parentElement.closest(".atlas-dialog-panel").scrollTop=e.offsetTop-117);
 await shot("Profil-Verlauf");
 await escape();
 await tab("Nutzungsverlauf");
 await exists("Runden");
 await shot("Verlauf",true);
 if(!quick){
   await page.getByRole("button",{name:/Neu registriert/}).first().click();
   await page.getByRole("dialog",{name:"Neue Konten"}).getByText(/Personen/).first().waitFor();
   await escape();
   await click("Weitere Runden anzeigen");await exists("Weniger anzeigen");await click("Weniger anzeigen");
   await click("Abgegeben");await exists("Runden");
   await click("Filter");await page.getByLabel("Übung oder Katalog").fill("Herzmetabolismus");await click("Filter anwenden");
   await exists("KV16 · Herzmetabolismus");
   await exists("Mit passender Nutzung");
   await click("«Herzmetabolismus»");
 }
 await tab("Nutzerverwaltung");
 await exists("320 Treffer");
 await shot("Konten");
 await tab("Übersicht");await exists("Spitze 38");
 await page.setViewportSize({width:390,height:844});
 await shot("Mobil-Uebersicht",true);await shot("Mobil-Start");
 await tab("Live-Aktivität");await exists("jetzt aktiv");
 await shot("Mobil-Live");
 await page.getByRole("button",{name:/Alina Berger/}).first().click();
 await exists("Aktivitätskalender");
 await page.getByRole("dialog").getByLabel("Zeitraum").selectOption("month");
 await exists("Lernverlauf");
 await shot("Mobil-Profil");
 await escape();
 await page.setViewportSize({width:820,height:1080});
 await tab("Übersicht");await exists("Spitze 38");
 await shot("Tablet");
 await page.emulateMedia({colorScheme:"dark"});
 await shot("Dunkel");
 if(!quick){
   await page.emulateMedia({colorScheme:"light"});
   await page.setViewportSize({width:1440,height:990});
   await page.getByLabel("Zeitraum",{exact:true}).selectOption("today");
   await exists("Spitze 38");
   const chart=page.getByRole("slider");
   await chart.focus();await chart.press("Home");await chart.press("ArrowRight");
   await chart.press("Shift+ArrowRight");await chart.press("Enter");
   await page.getByRole("dialog").waitFor();await escape();
   for (const metric of ["starts","finishes","registrations","active","concurrent"]) {
     await page.getByLabel("Diagrammwert").selectOption(metric);
     await page.getByRole("button",{name:/Spitze/}).first().click();
     await page.getByRole("dialog").waitFor();await page.getByRole("dialog").getByText(/Personen|Runden/).first().waitFor();await escape();
   }
   await page.getByLabel("Zeitraum",{exact:true}).selectOption("week");await exists("Spitze 38");
   const cell=page.locator('[data-cell="67"]');
   await cell.focus();await cell.press("ArrowRight");await page.keyboard.press("ArrowLeft");await page.keyboard.press("Enter");
   await page.getByRole("dialog").getByText(/Personen pro Tag/).waitFor();await escape();
   await page.getByLabel("Wert der Heatmap").selectOption("starts");await cell.click();
   await page.getByRole("dialog").getByText(/Runden/).first().waitFor();await escape();
   await page.getByLabel("Zeitraum",{exact:true}).selectOption("custom");
   await page.getByRole("dialog").getByLabel("Von").fill("2026-12-18");await page.getByRole("dialog").getByLabel("Bis").fill("2026-12-20");await click("Anzeigen");
   await exists("Datum ändern");
   await click("Filter");
   const form=page.getByRole("dialog");
   await form.getByLabel("Studienjahr").selectOption("2");
   await form.getByLabel("Lernmodus").selectOption("exam");
   await form.getByRole("combobox",{name:"Block",exact:true}).selectOption("j2-block1");
   await click("Filter anwenden");
   await page.getByRole("button",{name:/Spitze/}).first().waitFor();await shot("Gefiltert");
   await click("Filter · 3");await click("Filter zurücksetzen");await click("Filter anwenden");
   await tab("Nutzerverwaltung");await exists("320 Treffer");
   for(const value of ["lastActive","daysActive","started","activity"]){
      await page.getByLabel("Sortieren nach").selectOption(value);await exists("320 Treffer");
   }
   await page.getByRole("searchbox").fill("Alina Berger");
   await exists("1 Treffer");await page.getByRole("button",{name:/Alina Berger/}).first().click();
   await exists("Als Nutzer:in ansehen");
   await click("Als Nutzer:in ansehen");await exists("Vorschau beenden");
   await click("Vorschau beenden");await exists("Als Nutzer:in ansehen");
   const testSwitch=form.getByRole("switch",{name:"Testkonto"});
   await testSwitch.click({force:true});await exists("Als Testkonto markiert.");
   assert.ok(await testSwitch.isChecked());assert.equal((await report("live")).live.counts.active,11);
   await testSwitch.click({force:true});await exists("Kennzeichnung entfernt.");
   assert.equal((await report("live")).live.counts.active,12);
   await form.getByRole("button",{name:"Aktivität"}).click();
   await exists("Aktivitätskalender");await exists("Lernverlauf");
   await form.locator('[aria-pressed="false"][aria-label*="Dezember"]').first().click();
   await exists("Alle Tage");await click("Alle Tage");await escape();
   await tab("Live-Aktivität");await exists("jetzt aktiv");
   await click("Inaktiv 4");await exists("Präsenz vor weniger");await click("Aktiv 12");await exists("jetzt aktiv");
   for(const width of [320,360,440,600,768,950,1024,1110,1280]) {
     await page.setViewportSize({width,height:885});await page.waitForTimeout(40);
     const w=await page.evaluate(()=>document.documentElement.scrollWidth);
     assert.ok(w<=width+1,"Live overflow "+w+" at "+width);
   }
   await page.setViewportSize({width:1440,height:1000});
   const feed=page.getByRole("region",{name:"Aktuelle Ereignisse"});
   const anchor=feed.locator("[data-entry]").nth(4);
   await anchor.evaluate(el=>el.parentNode.scrollTop=190);await page.waitForTimeout(120);
   const original=await anchor.boundingBox();
   const refresh=()=>page.getByRole("button",{name:/Aktualisiert um/}).click();
   extraFeed=true;await refresh();await exists("Daria Beispiel");await page.waitForTimeout(260);
   const updated=await feed.locator("[data-entry]").nth(5).boundingBox();
   assert.ok(Math.abs(updated.y-original.y)<3,"timeline scroll anchor");
   deny=true;await refresh();await exists("Diese Daten sind für ATLAS-Admin-Konten verfügbar.");
   assert.equal(await page.getByText("Alina Berger",{exact:true}).count(),0,"no stale data after revocation");
   deny=false;hideMeasurement=true;await click("Erneut laden");await exists("Die Aktivitätsmessung ist ausgeschaltet.");
   await tab("Nutzerverwaltung");await exists("320 Treffer");
   hideMeasurement=false;
   await tab("Übersicht");await page.getByLabel("Zeitraum",{exact:true}).selectOption("week");await exists("Spitze 38");await tab("Live-Aktivität");await exists("jetzt aktiv");
   await page.getByRole("button",{name:/Alina Berger/}).first().click();await exists("Lernverlauf");
   await page.evaluate(()=>{localStorage.removeItem("atlas-supabase-session-v1");window.dispatchEvent(new Event("atlas-auth-session-changed"))});
   await exists("Melde dich mit einem ATLAS-Admin-Konto");
   assert.equal(await page.getByRole("dialog").count(),0);
   assert.equal(await page.getByText("Alina Berger",{exact:true}).count(),0);
   await as(null,null);
   const scopes=(await db.query("select distinct scope from atlas_activity.audit where actor=$1",[admin])).rows.map(r=>r.scope);
   for(const scope of ["live","test-account","person","timeline","directory","details","account"])assert.ok(scopes.includes(scope),scope);
   console.log("Interactions, account preview, scroll anchor, audit, access revocation and logout OK");
 }
 assert.equal(rpc.some(([fn])=>fn==="atlas_activity_record"),false);
 assert.deepEqual(errors,[]);assert.deepEqual(issues,[]);
 console.log("Browser OK",rpc.length);
 await browser.close();await db.close();
}
main().catch(async e=>{
 console.error(e.message,e.stack?.slice(0,700));
 if(browser?.contexts()[0]?.pages()[0]){
  const page=browser.contexts()[0].pages()[0];
  console.log((await page.locator("body").innerText().catch(()=>"")).slice(0,1800));
  await page.screenshot({path:path.join(out,"debug.png")}).catch(()=>{});
 }
 await browser?.close();process.exit(1);
});
