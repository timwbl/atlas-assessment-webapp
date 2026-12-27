const {suite,assert,body,btn,visit,byText,checkText,target,dataPath,url,result,base,getSeed,save}=require("./browser.cjs");
const self={...target,sourceSummary:"",block:"EKP",active:true,lectureCode:"EKP",id:"altfragen_j4_ekp_selbsttest",title:"EKP · Selbsttestfragen"};
const exam={...self,block:"Altfragen",id:"altfragen_j4_ekp_altpruefungen",title:"EKP · Altprüfungsfragen"};
const accessTable="**/rest/v1/altfragen_access_requests?*";
const privateRoute="/api/assessments/"+exam.id;
const dataLink=id=>'main a[href*="/assessment/'+id+'"]';
const off={mode:"off"};
const free={mode:"free",day:"2026-12-25",rounds:[]};
const reply=(route,json,status=200)=>route.request().method()==="OPTIONS" ? route.fallback() :
 route.fulfill({status,json,headers:{"Access-Control-Allow-Origin":base,"Cache-Control":"no-store"}});
const refresh=p=>p.evaluate(()=>window.dispatchEvent(new Event("atlas-altfragen-access-changed")));
async function privateData(p,permitted=()=>true){
 await p.route("**/api/assessments/ekp-summary",r=>reply(r,{assessment:self}));
 await p.route("**/api/assessments/"+self.id,r=>reply(r,{assessment:self}));
 await p.route("**/api/altfragen/kataloge*",r=>permitted()?reply(r,{assessments:[{assessment:exam}]}):reply(r,{},403));
 await p.route("**"+privateRoute,r=>permitted()?reply(r,{assessment:exam}):reply(r,{},403));
}
const checkCache=async p=>{
 const text=await p.evaluate(async()=>new Promise((resolve,reject)=>{
 const req=indexedDB.open("atlas-assessment-cache",2);
 req.onerror=()=>reject(req.error);
 req.onupgradeneeded=()=>req.transaction.abort();
 req.onsuccess=()=>{const db=req.result; const read=db.transaction("assessmentSets").objectStore("assessmentSets").getAll();
 read.onerror=()=>reject(read.error);
 read.onsuccess=()=>{db.close();resolve(JSON.stringify(read.result))}};
 }).catch(()=>""));
 assert.ok(!text.includes(exam.id)&&!text.includes(self.id),"protected questions in public cache");
 return text.length;
};
const checkPrivateAbsent=async p=>assert.doesNotMatch(await body(p),/Altprüfungsfragen|Zitronensäurezyklus/);
suite("zugang",async run=>{
 for(const [type,code,expected,object] of [
  ["abgelaufen",401,"Bitte erneut anmelden"],["gesperrt",403,"Kein Zugriff"],["tarif",402,"Kein Zugriff"],
  ["fehlt",404,"Übung nicht gefunden"],["veraltet",409,"Der Inhalt hat sich geändert"],
  ["id",200,"Der Inhalt hat sich geändert",{...target,id:"anderer-satz"}],
  ["leer",200,"Keine Fragen verfügbar",{...target,questions:[]}],
  ["inaktiv",200,"Übung nicht gefunden",{...target,active:false}],
  ["fehler",503,"Übung konnte nicht geladen werden"]
 ]){
  await run("antwort-"+type,{open:false},async p=>{
   let fail=true;
   await p.route("**"+dataPath+"*",r=>fail?reply(r,{assessment:object},code):r.fallback());
   for(const route of [url.detail,url.quiz]){
    await visit(p,route,"main [role=alert]",20);
    assert.equal(await p.locator("main h1").first().innerText(),expected);
    assert.equal(await p.locator(".question-option,.kprim-toggle-group").count(),0);
   }
   if(code===503){
    fail=false;
    await btn(p,"Erneut versuchen").click();
    await p.locator(".question-option").first().waitFor();
   }
   return {expected,code};
  });
 }
 await run("unbekannte-id",{},async p=>{
  for(const route of ["/assessment/ux_kennt_diese_id_nicht","/quiz/ux_kennt_diese_id_nicht"]){
   await visit(p,route,"main [role=alert]",10);await checkText(p,"Übung nicht gefunden");
  }
 });
 await run("fehlende-runde",{open:false},async p=>{
   await visit(p,url.resume,"main [role=alert]",20);
   await checkText(p,"Keine offene Runde gefunden");
   await p.getByRole("link",{name:"Neue Runde wählen"}).click();
   await checkText(p,"Training starten");
 });
 await run("cache-und-sperre",{open:false},async p=>{
  await visit(p,"detail");
  let code=503;
  await p.route("**"+dataPath+"*",r=>reply(r,{},code));
  await visit(p,url.detail,"main a[href*='/quiz/']",20);
  await checkText(p,/Gespeicherte Ausgabe/);
  code=403;
  await btn(p,"Erneut laden").click();
  await checkText(p,"Kein Zugriff");
  assert.doesNotMatch(await body(p),/Herzmetabolismus/);
  code=404;
  await visit(p,url.quiz,"main [role=alert]",20);
  await checkText(p,"Übung nicht gefunden");
 });
 for(const [name,code,json,expected] of [
  ["leer",200,{assessments:[]},/noch keine Übungen verfügbar/],
  ["fehler",503,{},/Der Katalog konnte nicht geladen werden/],
  ["falsches-format",200,{unbekannt:[]},/Der Katalog konnte nicht geladen werden/]
 ]){
  await run("katalog-"+name,{},async p=>{
   await p.route("**/api/assessments/summaries*",r=>reply(r,json,code));
   await visit(p,"library");await checkText(p,expected);
  });
 }
 await run("katalog-offline",{},async p=>{
  await visit(p,"library"); await p.locator(result).first().waitFor();
  await p.route("**/api/assessments/summaries*",r=>reply(r,{},503));
  await visit(p,"library"); await checkText(p,/Gespeicherter Katalog/);
  await p.locator(result).first().waitFor();
 });
 for(const role of ["pending","denied","standard"]){
  await run("freigabe-"+role,{role},async p=>{
   let sent=0,fetches=0;
   p.on("request",r=>{if(r.url().includes("kataloge"))fetches++;if(r.url().includes("altfragen/requests"))sent++});
   await visit(p,"alt");
   await checkText(p,role==="pending"?/Freigabe steht noch aus/:role==="denied"?/wurde abgelehnt/:"Freigabe anfragen");
   await save(p,"freigabe-"+role);
   if(role==="pending")await btn(p,"Status prüfen").click();
   assert.equal(fetches,0);assert.equal(sent,0);
   return {fetches,sent};
  });
 }
 await run("freigabe-fehler",{role:"pending"},async p=>{
  let failed=true;
  await p.route(accessTable,r=>failed?reply(r,{},503):r.fallback());
  await visit(p,"alt");await checkText(p,/Freigabe konnte nicht geprüft/);
  failed=false;await btn(p,"Erneut versuchen").click();await checkText(p,/Freigabe steht noch aus/);
 });
 await run("ekp-ohne-freigabe",{year:"year4",role:"denied"},async p=>{
  await privateData(p,()=>false);
  await visit(p,"library");await p.locator(dataLink(self.id)).first().click();
  await checkText(p,"Training starten");await save(p,"ekp-selbsttest");
  await visit(p,"/assessment/"+exam.id);await checkText(p,/wurde abgelehnt/);await checkPrivateAbsent(p);
  return {cache:await checkCache(p)};
 });
 await run("ekp-mit-freigabe",{year:"year4",role:"approved"},async p=>{
  let allowed=true;
  await privateData(p,()=>allowed);
  await p.route(accessTable,r=>allowed?r.fallback():reply(r,[]));
  await visit(p,"/altfragen?year=year4&exam=EKP");await p.locator(dataLink(exam.id)).first().waitFor();
  assert.equal(await p.locator(dataLink(self.id)).count(),0);
  const card=p.locator(".ekp-catalog");
  const row=card.locator('a[href*="quick=random"]');
  await row.waitFor();
  for(const width of [1440,320,390]){
   await p.setViewportSize({width,height:844});
   const count=await card.locator(".ekp-catalog-count").boundingBox();
   const header=await card.locator("section > strong").boundingBox();
   const choice=await row.boundingBox();
   assert.ok(Math.abs(header.x-count.x)<1 && Math.abs(choice.x-count.x)<1,"EKP: Einzug links bei "+width);
   assert.ok(Math.abs(choice.x+choice.width-count.x-count.width)<1,"EKP: Einzug rechts bei "+width);
   assert.ok(choice.height>=44 && await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"EKP: Breite und Touchziel bei "+width);
  }
  await save(p,"ekp-altpruefung");
  await p.locator(dataLink(exam.id)).first().click();
  await checkText(p,"Training starten");await checkText(p,/Altprüfungsfragen/);
  allowed=false;await refresh(p);await checkText(p,"Freigabe anfragen");await checkPrivateAbsent(p);
  return {cache:await checkCache(p)};
 });
 await run("kontowechsel",{role:"approved",year:"year4"},async p=>{
  let allowed=true;
  await privateData(p,()=>allowed);
  await visit(p,"/assessment/"+exam.id);await checkText(p,"Training starten");
  const replacement=await getSeed({role:"denied",size:0,open:false,year:"year2"});
  allowed=false;
  await p.evaluate(seed=>{
    const key="atlas-supabase-session-v1",oldValue=localStorage.getItem(key);
    for(const [k,v] of Object.entries(seed.local))localStorage.setItem(k,v);
    window.dispatchEvent(new StorageEvent("storage",{key,oldValue,newValue:seed.local[key]}));
  },replacement);
  await checkText(p,/abgelehnt/);await checkPrivateAbsent(p);
  assert.equal(await p.locator("a[href*='/quiz/']").count(),0);
  return {cache:await checkCache(p)};
 });
 await run("plus-ohne-freigabe",{role:"pending"},async p=>{
  let fetches=0;
  await p.route("**/api/plus",r=>reply(r,{mode:"plus",approved:false}));
  p.on("request",r=>{if(r.url().includes(privateRoute)||r.url().includes("kataloge"))fetches++});
  await visit(p,"alt");await checkText(p,/ATLAS\+ ist aktiv/);await checkText(p,/Freigabe steht/);
  await visit(p,"/assessment/"+exam.id);await checkText(p,/Freigabe steht/);
  assert.equal(fetches,0);
 });
 await run("plus-wechsel",{role:"approved"},async p=>{
  let approved=true;
  await privateData(p,()=>approved);
  await p.route("**/api/plus",r=>reply(r,{mode:"plus",approved}));
  await p.route(accessTable,r=>approved?r.fallback():reply(r,[]));
  await visit(p,"/assessment/"+exam.id);await checkText(p,"Training starten");
  approved=false;await refresh(p);await checkText(p,/ATLAS\+ ist aktiv/);await checkPrivateAbsent(p);
 });
 await run("plus-fehler",{open:false},async p=>{
  let failed=true;
  await p.route("**/api/plus",r=>failed?reply(r,{error:"Fehler"},503):reply(r,off));
  await visit(p,url.detail);await checkText(p,/Zugang konnte nicht geprüft/);
  failed=false;await btn(p,"Erneut versuchen").click();await checkText(p,"Training starten");
 });
 await run("gratis",{},async p=>{
  let sent=0;
  await p.route("**/api/plus",r=>{if(r.request().method()==="POST")sent++;return reply(r,free)});
  await visit(p,"train");await checkText(p,/1 von 1 übrig/);await checkText(p,/5 von 5 übrig/);
  await checkText(p,/CHF 5/);await checkText(p,/ohne automatische Verlängerung/);await save(p,"tagesrunden");
  await visit(p,url.detail);await checkText(p,"Übungsrunde starten");
  await visit(p,"alt");await checkText(p,/Zahlung allein/);
  await visit(p,"anki");assert.doesNotMatch(await body(p),/CHF 5/);
  assert.equal(sent,0);return {sent};
 });
}).catch(e=>{console.error(e);process.exitCode=1});
