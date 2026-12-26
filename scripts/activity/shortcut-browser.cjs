// The navigation uses the member status already fetched by the app. The menu
// must still obtain a separate admin session from the established gate.
const { launchBrowser } = require("../test-browser.cjs");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {admin}=require("./db.cjs");
const output=path.resolve(process.env.ACTIVITY_OUTPUT||"../outputs/ATLAS-Activity");
const origin="http://127.0.0.1:47960";
const web=process.argv.includes("--webkit");
const user={id:admin,email:"admin@example.invalid",user_metadata:{name:"Alex Muster",atlas_release_5_0_seen:true,
  atlas_study_settings:{studyYear:"year2",semester:"hs",examPreparation:{mode:"semester",selectedExams:[]},ariEnabled:false},
  atlas_semester_announcement_fs2027_seen:true}};
const list=["Herzmetabolismus","Verdauung","Säure-Basen-Haushalt","Glomeruläre Filtration"].map((title,i)=>({
  id:"example_"+i,title,lectureCode:"KV"+[16,2,9,4][i],block:"j2-block"+[1,2,3,3][i],
  questionCount:20,questionIds:Array.from({length:20},(_,n)=>"q"+n),active:true,tags:[],sourceSummary:"Synthetische Testdaten"
}));
let browser,page;
async function main(){
 fs.mkdirSync(output,{recursive:true});
 browser=await launchBrowser(web ? "webkit" : "chromium", { headless: true });
 const context=await browser.newContext({locale:"de-CH",timezoneId:"Europe/Zurich",reducedMotion:"reduce",
    serviceWorkers:"block",colorScheme:"light",viewport:{width:1440,height:950}});
 page=await context.newPage();page.setDefaultTimeout(12000);
 let role="student",checks=0,posts=0;
 const errors=[];
 page.on("pageerror",err=>errors.push(err.message));
 await page.addInitScript(user=>{
   if (location.search==="?intro") sessionStorage.removeItem("atlas:tab-intro");
   else sessionStorage.setItem("atlas:tab-intro","1");
   localStorage.setItem("atlas-supabase-session-v1",JSON.stringify({user,access_token:"local-session"}));
 },user);
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  const respond=(json,status=200)=>route.fulfill({json,status,headers:{"access-control-allow-origin":origin,
    "access-control-allow-headers":"authorization, apikey, content-type, prefer, range, accept, x-client-info",
    "access-control-allow-methods":"GET, POST, PUT, PATCH, DELETE, OPTIONS"}});
  if(![origin,"http://127.0.0.1:47961"].includes(url.origin))return route.abort();
  if(req.method()==="OPTIONS")return respond({});
  if(p==="/auth/v1/user")return respond(user);
  if(p==="/rest/v1/profiles")return respond([{id:admin,email:user.email,display_name:"Alex Muster",role,study_year:2}]);
  if(p==="/api/maintenance/member"){
    checks++;
    return respond({role,priority:role==="admin",closeCircle:false});
  }
  if(p==="/rest/v1/rpc/atlas_activity_config")return respond({enabled:false});
  if(p==="/api/admin/access"){
    if(req.method()==="GET")return respond({authenticated:false},401);
    assert.equal(req.headers().authorization,"Bearer local-session");
    posts++;return respond({authenticated:role==="admin"},role==="admin"?200:403);
  }
  if(p==="/rest/v1/rpc/atlas_admin_overview")return respond({accounts:320,activeWeek:300,newWeek:12,unconfirmed:1,pendingRequests:2,pendingReviews:0});
  if(p==="/api/assessments/counts")return respond({exercises:4,pastExams:0,questions:80});
  if(p==="/api/assessments/summaries")return respond({assessments:list});
  if(p==="/api/plus")return respond({mode:"off"});
  if(p.startsWith("/api/") && !p.includes("version"))return respond({});
  if(url.origin!==origin)return respond([]);
  return route.continue();
 });
 const shortcut=page.getByRole("link",{name:"Admin",exact:true});
 const support=page.getByRole("button",{name:"Unterstütze ATLAS"});
 const load=async()=>{
   await page.goto(origin+"/assessments",{waitUntil:"domcontentloaded"});
   await (role==="admin"?shortcut:support).waitFor();
   assert.equal(await (role==="admin"?support:shortcut).count(),0);
   await page.waitForTimeout(550);
 };
 await load();assert.ok(checks>0);
 assert.equal(await shortcut.count(),0,"student");
 await page.setViewportSize({width:375,height:812});
 assert.equal(await shortcut.count(),0);
 const changeRole=async next=>{role=next;await page.evaluate(()=>window.dispatchEvent(new Event("atlas-membership-changed")))};
 await changeRole("admin");await shortcut.waitFor();
 assert.equal(await shortcut.getAttribute("href"),"/admin");
 assert.match(await shortcut.evaluate(el=>getComputedStyle(el).backgroundColor),/rgb\(190, 41, 56\)/);
 const cap=async(name,width,height)=>{
   await page.mouse.move(1,210);
   await page.screenshot({path:path.join(output,(web?"WebKit-":"")+name+".png"),clip:{x:0,y:0,width,height},animations:"disabled"});
 };
 for(const width of [320,355,375,390,430,481,760,900,901,1024,1440]){
   await page.setViewportSize({width,height:920});await page.waitForTimeout(120);
   const rect=await shortcut.boundingBox();
   assert.equal(await support.count(),0,"no support button for admins at "+width);
   const [avatar,brand]=await Promise.all([page.locator(".account-avatar").first().boundingBox(),page.locator(".atlas-brand").first().boundingBox()]);
   assert.ok(rect && rect.width>=58 && rect.height>=36 && rect.x+rect.width<=width+1,"control size "+width);
   assert.ok(rect.x>=brand.x+brand.width-1,"brand collision "+width);
   if(width<=900)assert.ok(rect.x+rect.width<=avatar.x+1,"avatar collision "+width);
   assert.ok(await shortcut.evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}),"clickable "+width);
   if(width===390)await cap("Mobil-Admin-Button",width,120);
   if(width===1440)await cap("Admin-Button",width,159);
 }
 await changeRole("student");await shortcut.waitFor({state:"detached"});
 await support.waitFor();
 await support.click();
 const dialog=page.getByRole("dialog",{name:"Unterstütze ATLAS"});
 await dialog.waitFor();
 await dialog.getByRole("button",{name:"Schliessen"}).click();
 await dialog.waitFor({state:"detached"});
 assert.equal(posts,0,"no pre-authorisation");
 await changeRole("admin");await shortcut.waitFor();
 await shortcut.focus();await page.keyboard.press("Enter");await page.getByRole("navigation",{name:"Admin-Navigation"}).waitFor();
 assert.equal(new URL(page.url()).pathname,"/admin");assert.ok(posts>0);
 await page.setViewportSize({width:390,height:844});await load();
 await shortcut.click();await page.getByRole("navigation",{name:"Admin-Navigation"}).waitFor();
 assert.equal(new URL(page.url()).pathname,"/admin");
 await page.emulateMedia({reducedMotion:"no-preference"});
 await page.goto(origin+"/assessments?intro",{waitUntil:"domcontentloaded"});
 const intro=page.getByRole("dialog",{name:"ATLAS",exact:true});
 // With motion enabled a fresh tab must accept a search without dismissing an intro.
 const search=page.getByRole("searchbox",{name:"Übungen suchen"});
 await search.waitFor();
 assert.equal(await intro.count(),0,"no blocking intro over the library");
 await search.focus();await page.keyboard.type("KV 16");
 await page.locator('main a[href="/assessment/example_0"]').waitFor();
 assert.equal(await page.locator('main [data-exercise]').count(),1);
 await shortcut.waitFor();
 assert.equal(await support.count(),0);
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.goto(origin+"/nutzungsbedingungen",{waitUntil:"domcontentloaded"});
 assert.match(await page.locator("main").innerText(),/Aktivität aller Konten/);
 await page.getByRole("link",{name:"Lernaktivität und Datenschutz"}).click();
 const documentArea=page.getByRole("region",{name:"Datenschutzerklärung"});
 await documentArea.locator("#aktivitaet").waitFor();
 assert.equal(new URL(page.url()).hash,"#aktivitaet");
 const notice=await documentArea.locator("#aktivitaet").innerText();
 for(const statement of ["alle Konten","Live-Ansicht","30 Sekunden","30 Tage","keine Tasten","24 Stunden"])assert.ok(notice.includes(statement),statement);
 await page.getByRole("link",{name:"Auskunft und Widerspruch"}).click();
 assert.equal(new URL(page.url()).hash,"#rechte");
 await documentArea.locator("#rechte").waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 assert.deepEqual(errors,[]);
 console.log("Legal OK: terms, scope, notice, retention, rights and anchors");
 console.log("Shortcut OK: support only for students, role revocation, red button at 320–1440 px, keyboard, mobile click, separate admin session");
 await browser.close();
}
main().catch(async e=>{
 console.error(e.stack?.slice(0,850));
 if(page){
  console.log((await page.locator("body").innerText().catch(()=>"")).slice(0,750));
  await page.screenshot({path:path.join(output,"debug-shortcut.png")}).catch(()=>{});
 }
 await browser?.close();process.exit(1);
});
