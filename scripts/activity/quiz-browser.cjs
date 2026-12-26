// Full browser -> QuizEngine -> sync and activity -> PostgreSQL. Only loopback traffic.
const { launchBrowser } = require("../test-browser.cjs");
const assert=require("node:assert/strict");
const {database,id}=require("./db.cjs");
const origin="http://127.0.0.1:47960";
const owner=id(7);
const user={id:owner,email:"learner@example.invalid",user_metadata:{name:"Alex Muster",
  atlas_study_settings:{studyYear:"year2",semester:"hs",examPreparation:{mode:"semester",selectedExams:[]},ariEnabled:false},
  atlas_semester_announcement_fs2027_seen:true}};
const assessment={id:"activity_fixture",lectureCode:"KV16",title:"Testkatalog",block:"j2-block1",active:true,
  questions:[1,2,3].map(n=>({id:"fixture_"+n,stem:"Testfrage "+n,type:"A",explanation:"Nur für den Browsertest.",
    options:[1,2,3,4,5].map(i=>({id:String.fromCharCode(i+64),text:"Antwortvariante "+i,correct:i===1}))}))};
let browser,page;
async function main(){
 const pg=await database();
 await pg.db.query("insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3)",[owner,user.email,JSON.stringify(user.user_metadata)]);
 await pg.db.query("insert into profiles(id,display_name,study_year) values ($1,'Alex Muster',2)",[owner]);
 await pg.db.exec("update atlas_activity.policy set started_at=now()-interval '24 hours'");
 await pg.as(owner);
 const progress=new Map(),activity=[],errors=[],hosts=new Set();
 let failAnalytics=false,rejected=0,daily=false,writes=0;
 const dailyId="atlas_day_e35d816f-0123-4567-8800-123456780012";
 const fast="block-readiness:j2-block1";
 browser=await launchBrowser(process.argv.includes("--webkit") ? "webkit" : "chromium", { headless: true });
 async function learner(){
  const context=await browser.newContext({viewport:{width:1380,height:912},timezoneId:"Europe/Zurich",locale:"de-CH",
    reducedMotion:"reduce",serviceWorkers:"block"});
  const p=await context.newPage();
  await p.addInitScript(user=>{
    sessionStorage.setItem("atlas:tab-intro","1");
    localStorage.setItem("atlas-supabase-session-v1",JSON.stringify({user,access_token:"fixture-learner"}));
  },user);
  p.setDefaultTimeout(9000);
  p.on("pageerror",e=>{errors.push(e.message);console.error("Page error",e.message.slice(0,210))});
  await p.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   const respond=(json,status=200)=>route.fulfill({json,status,headers:{"access-control-allow-origin":origin,
    "access-control-allow-headers":"authorization, apikey, content-type, prefer, range, accept, x-client-info","access-control-allow-methods":"GET, POST, PUT, PATCH, DELETE, OPTIONS"}});
   if(![origin,"http://127.0.0.1:47961"].includes(url.origin)){hosts.add(url.hostname);return route.abort()}
   if(req.method()==="OPTIONS")return respond({});
   if(path==="/api/maintenance/member")return respond({role:"student",priority:false,closeCircle:false});
   if(path==="/api/plus"){
    if(!daily)return respond({mode:"off"});
    return respond({mode:"free",day:"2026-12-24",rounds:[{id:dailyId,target:"j2-block1",kind:"short",finished:false}],
      assessment:{...assessment,id:dailyId,title:"Kurzrunde · 5 Fragen",
        questions:assessment.questions.map(q=>({...q,id:assessment.id+":"+q.id,sourceAssessmentId:assessment.id,sourceQuestionId:q.id}))}});
   }
   if(decodeURIComponent(path)==="/api/assessments/"+fast) {
     const questions=req.postDataJSON().map(key=>{
       const q=assessment.questions.find(q=>key===assessment.id+"::"+q.id);
       return {...q,id:key,sourceAssessmentId:assessment.id,sourceQuestionId:q.id};
     });
     return respond({assessment:{...assessment,id:fast,title:"Block 1 · Kurztraining",questions}});
   }
   if(path==="/api/admin/access")return respond({authenticated:true,editorial:false});
   if(path==="/api/admin/editorial"&&req.postDataJSON()?.op==="system")return respond({enabled:false});
   if(path==="/api/assessments/full")return respond({assessments:[{file:"fixture.json",assessment}]});
   if(path==="/api/assessments/"+assessment.id)return respond({assessment});
   if(path==="/api/assessments/summaries")return respond({assessments:[{file:"fixture.json",assessment}]});
   if(path==="/auth/v1/user")return respond(user);
   if(path==="/rest/v1/profiles")return respond([{id:owner,role:"student",display_name:"Alex Muster",study_year:2,email:user.email}]);
   if(path==="/rest/v1/user_progress"){
    if(req.method()==="GET")return respond([...progress.values()]);
    writes++;
    const payload=req.postDataJSON();
    const rows=Array.isArray(payload)?payload:[{...payload,assessment_id:url.searchParams.get("assessment_id").slice(3),user_id:owner}];
    for(const row of rows)progress.set(row.assessment_id,row);
    return respond(rows.map(({assessment_id,updated_at})=>({assessment_id,updated_at})));
   }
   if(path.startsWith("/rest/v1/rpc/atlas_activity_")){
    assert.equal(req.headers().authorization,"Bearer fixture-learner");
    if(path.endsWith("_config"))return respond(await pg.call("atlas_activity_config"));
    const data=req.postDataJSON();
    if(failAnalytics){rejected++;return respond({message:"unavailable"},503)}
    try{
      const ok=await pg.call("atlas_activity_record",[data.deployment_id,JSON.stringify(data.batch)]);
      assert.equal(ok,true);
      activity.push(...data.batch);
      return respond(ok);
    }catch(e){errors.push(e.message);console.error("Record failed",e.message,e.where);return respond({},400)}
   }
   if(url.origin!==origin)return respond([]);
   if(path.startsWith("/api/") && !path.includes("version"))return respond({});
   return route.continue();
  });
  return p;
 }
 const events=()=>activity.filter(e=>e.event && e.event!=="open");
 const current=()=>progress.get(assessment.id)?.progress;
 const waitFor=async(fn,label)=>{
  for(let n=0;n<120;n++){if(fn())return;await page.waitForTimeout(80)}
  throw new Error(label+" · "+events().map(e=>e.event).join(" / "));
 };
 const ready=async()=>{await page.getByText("Modus und Optionen").first().waitFor({state:"visible",timeout:30000});};
 const synced=async()=>page.locator('.learn-sync[data-state="synced"]').first().waitFor({state:"attached"});
 const options=async()=>{
   if(!await page.locator("details.quiz-session-options").evaluate(el=>el.open))await page.getByText("Modus und Optionen").first().click();
 };
 const button=name=>page.getByRole("button",{name,exact:true}).first().click();
 page=await learner();
 const path=origin+"/quiz/"+assessment.id+"?mode=training";
 await page.goto(path,{waitUntil:"domcontentloaded",timeout:60000});await ready();
 await waitFor(()=>events().length,"no start");
 assert.equal(events().length,1);
 const first=events()[0].round.id;
 assert.equal(events()[0].event,"start");
 await page.keyboard.press("a");
 // Leave before the 180 ms debounce, then let the existing cloud timer complete.
 const flushed=await page.evaluate(({owner,catalog})=>{
   window.dispatchEvent(new Event("pagehide"));
   const stored=JSON.parse(localStorage.getItem("atlas-assessment-progress-v1:ekp:"+owner)||"{}");
   window.dispatchEvent(new Event("pageshow"));
   return Object.keys(stored[catalog]?.activeSession?.answers||{}).length;
 },{owner,catalog:assessment.id});
 assert.equal(flushed,1,"navigation before debounce preserves last answer");
 await waitFor(()=>current()?.activeSession && Object.keys(current().activeSession.answers).length,"no synced answer");
 await synced();
 assert.equal(current().activeSession.roundId,first);
 assert.match(page.url(),/resume=1/);
 await page.reload({waitUntil:"domcontentloaded"});await ready();await page.waitForTimeout(400);
 assert.equal(events().length,1,"a reload should not add a new start");
 await options();await waitFor(()=>events().at(-1).event==="resume","resume");
 assert.equal(events().at(-1).round.id,first);
 const firstTab=page;
 page=await learner();
 await page.goto(firstTab.url(),{waitUntil:"domcontentloaded"});await ready();
 await page.waitForTimeout(500);assert.equal(events().length,2,"fresh device cannot start a second round");
 await options();await waitFor(()=>events().length>=3,"cross-device resume");
 assert.equal(events()[2].event,"resume");assert.equal(events()[2].round.id,first);
 await firstTab.context().close();
 await button("Prüfung");await button("Modus wechseln");
 await waitFor(()=>events().at(-1).event==="restart","mode change");
 const next=events().at(-1).round.id;
 assert.notEqual(next,first);
 assert.equal(events().at(-1).round.mode,"exam");
 await page.keyboard.press("a");
 await waitFor(()=>current()?.activeSession?.roundId===next,"mode switch sync");
 failAnalytics=true;
 await options();await button("Jetzt abgeben");await button("Übung abgeben");
 await waitFor(()=>current()?.attempts.some(item=>item.mode==="exam" && !item.roundId),"attempt must sync even on 503");
 assert.ok(rejected>0);
 failAnalytics=false;
 await page.evaluate(()=>window.dispatchEvent(new Event("online")));
 await waitFor(()=>events().some(e=>e.event==="finish"),"offline finish retry");
 assert.equal(events().at(-1).round.id,next);
 assert.doesNotMatch(JSON.stringify(activity),/Testfrage|Antwortvariante|Browsertest|fixture_1|answers|example.invalid/);
 const actions=async()=> (await pg.db.query("select action from atlas_activity.events where action<>'open' order by happened")).rows.map(x=>x.action);
 await pg.as(null,null);
 assert.deepEqual(await actions(),["start","resume","resume","restart","finish"]);
 await pg.as(owner);
 console.log("Quiz OK: start, synced answer, reload, second device, resume, exam restart, result sync during 503, replay");
 async function checkRound(url,kind,quick) {
   const index=events().length;
   await page.goto(url,{waitUntil:"domcontentloaded"});await ready();
   await waitFor(()=>events().length>index,"missing start of "+kind);
   const start=events()[index];
   assert.deepEqual([start.event,start.round.kind,start.round.quick],["start",kind,quick]);
   const savedId=kind==="daily"?dailyId:fast;
   if(quick!=="single")await waitFor(()=>progress.get(savedId)?.progress.activeSession?.roundId===start.round.id,"initial save");
   if(quick!=="single")await synced();
   const prior=progress.get(savedId)?.updated_at;
   await page.waitForTimeout(200);
   await page.reload({waitUntil:"domcontentloaded"});await ready();
   await page.waitForTimeout(360);
   assert.equal(events().length,index+1,"reload of "+kind+" must not add events");
   await page.keyboard.press("Tab");
   await waitFor(()=>events().length>index+1,"missing resume of "+kind);
   assert.deepEqual(events().slice(index).map(e=>[e.event,e.round.id]),[["start",start.round.id],["resume",start.round.id]]);
   if(quick!=="single")await waitFor(()=>progress.get(savedId)?.updated_at!==prior,"restored session sync");
   if(quick!=="single")await synced();
   await page.waitForTimeout(150);
   console.log(kind,quick,"reload OK");
 }
 await checkRound(path+"&quick=single&question=fixture_1","questions","single");
 await checkRound(origin+"/quiz/"+encodeURIComponent(fast)+"?quick=random&limit=15","practice","random");
 if(!process.argv.includes("--skip-daily")){
   daily=true;await checkRound(origin+"/quiz/"+dailyId,"daily","random");daily=false;
 }
 await page.goto(origin+"/admin#import",{waitUntil:"domcontentloaded"});
 await page.getByText("Quiz Preview",{exact:true}).waitFor({timeout:20000});
 const before=activity.length,priorWrites=writes;
 await button("Quiz Preview");await ready();
 assert.ok(await page.getByRole("button",{name:"Frage markieren"}).isDisabled());
 await page.keyboard.press("a");await options();
 await button("Jetzt abgeben");await button("Übung abgeben");
 await page.waitForTimeout(650);
 assert.equal(writes,priorWrites,"preview may not write answers or active sessions");
 console.log("Editor preview OK");
 await page.waitForTimeout(450);await page.keyboard.press("Tab");await page.waitForTimeout(250);
 assert.equal(activity.length,before,"admin shell must never generate study telemetry");
 assert.deepEqual(errors,[]);assert.deepEqual([...hosts],[]);
 await browser.close();await pg.db.close();
}
main().catch(async e=>{
 console.error(e.stack?.slice(0,990));if(page)console.log((await page.locator("body").innerText().catch(()=>"")).slice(0,1100));
 await browser?.close();process.exit(1);
});
