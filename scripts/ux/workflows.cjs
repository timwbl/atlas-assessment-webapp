// Integration paths with two separate browser stores, real local PDFs and a stubbed free plan.
const {suite,assert,client,visit,main,body,btn,checkText,historyKey,history,save,status,local,url,target,dataPath,origins,base,fs,path,out,engine}=require("./browser.cjs");
require("./ts-loader.cjs");
const {pool}=require("./fixture.cjs");
const {grantDay,publicDay,renderGrant}=require("../../lib/dailyRounds");
const clean=seed=>{
 const next=structuredClone(seed);
 for(const key of Object.keys(next.local))if(key.startsWith(historyKey(next.id)))delete next.local[key];
 return next;
};
const remote=async p=>(await(await fetch(origins[1]+"/state",{headers:{authorization:"Bearer ux-"+p.seed.id}})).json()).rows.find(x=>x.assessment_id===target.id)?.progress;
const sync=p=>p.locator(".learn-sync[data-state=synced]").first().waitFor({timeout:13500});
const end=async p=>{
 await p.locator("details.quiz-session-options summary").click();
 await btn(p,"Jetzt abgeben").click();
 await btn(p,"Übung abgeben").click();
 await p.locator(".result-score").waitFor();
};
const compare=(a,b)=>{for(const field of ["questionOrder","optionOrder","roundId","currentQuestionIndex","answers","revealedQuestionIds"])assert.deepEqual(a[field],b[field],field)};
const pdfBytes=data=>{
 assert.equal(data.subarray(0,5).toString(),"%PDF-");
 assert.match(data.subarray(-128).toString(),/%%EOF\s*$/);
 assert.ok(data.length>10000);
};
suite("zusatz",async run=>{
 await run("zwei-geraete",{size:0},async phone=>{
   await visit(phone,"quiz");
   await phone.keyboard.press("b");
   await phone.keyboard.press("Enter");await checkText(phone,/Begründung der richtigen Antwort/);
   await phone.waitForTimeout(400);
   await phone.locator(".quiz-action-buttons .btn-primary").click();await status(phone,2);
   await phone.locator(".kprim-toggle-group button").first().tap();
   await phone.waitForTimeout(380);await sync(phone);
   const fromPhone=(await history(phone)).activeSession;
   compare((await remote(phone)).activeSession,fromPhone);
   const second=await client(phone.context().browser(),{seed:clean(phone.seed),width:1440,height:900});
   try{
     // Same account, no local history, normal desktop entry.
     await visit(second,"home");
     assert.match(await body(second),/Frage 2 von 20/);
     await main(second).locator("[data-next]").click();await status(second,2);
     assert.equal(await second.locator(".kprim-toggle-group button").first().getAttribute("aria-pressed"),"true");
     await second.waitForTimeout(400);
     compare((await history(second)).activeSession,fromPhone);
     await second.locator(".kprim-toggle-group button").nth(3).click();
     await second.waitForTimeout(400);await sync(second);
     const fromLaptop=(await history(second)).activeSession;
     compare((await remote(second)).activeSession,fromLaptop);
     // Return to the phone and pull changes from another client.
     await visit(phone,"home");
     await phone.evaluate(()=>window.dispatchEvent(new Event("online")));
     await phone.waitForTimeout(700);
     compare((await history(phone)).activeSession,fromLaptop);
     await main(phone).locator("[data-next]").click();await status(phone,2);
     assert.equal(await phone.locator(".kprim-toggle-group button").nth(3).getAttribute("aria-pressed"),"true");
     assert.deepEqual(second.errors,[]);
     return {position:2,forward:true,return:true};
   } finally {await second.done()}
 });
 await run("direkt-faellt-nicht-zurueck",{},async phone=>{
   const second=await client(phone.context().browser(),{seed:clean(phone.seed),width:1280,height:780});
   try{
     await second.route("**/rest/v1/user_progress?*",async r=>{await second.waitForTimeout(400);await r.continue()});
     await second.goto(url.resume);await status(second,8);
     assert.equal(await second.locator(".quiz-question-title").innerText(),target.questions[7].stem);
     await second.waitForTimeout(380);
     const current=(await history(second)).activeSession;
     assert.equal(Object.keys(current.answers).length,7);
     compare(current,(await remote(second)).activeSession);
     assert.deepEqual(second.errors,[]);
   } finally {await second.done()}
 });
 await run("alter-zwischenstand",{},async phone=>{
   const seed=structuredClone(phone.seed),key=historyKey(seed.id);
   const old=JSON.parse(seed.local[key]);
   const round=old[target.id].activeSession;
   round.currentQuestionIndex=1;
   round.lastOpenedAt="2026-12-24T14:38:00.000Z";
   round.answers=Object.fromEntries(Object.entries(round.answers).slice(0,1));
   round.revealedQuestionIds=round.revealedQuestionIds.slice(0,1);
   seed.local[key]=JSON.stringify(old);
   seed.local[key+":synced"]=JSON.stringify(JSON.parse(seed.local[key+":synced"]).map(([id,stamp])=>[id,id===target.id?round.lastOpenedAt:stamp]));
   const second=await client(phone.context().browser(),{seed,width:1440,height:900});
   try{
     await second.route("**/rest/v1/user_progress?*",async r=>{await new Promise(resolve=>setTimeout(resolve,410));await r.continue()});
     await second.goto(url.resume);
     const bar=second.locator("[role=progressbar][aria-valuenow]").first();
     await bar.waitFor();assert.equal(await bar.getAttribute("aria-valuenow"),"8","another device advanced");
     await second.waitForTimeout(950);
     const now=(await history(second)).activeSession;
     compare(now,(await remote(phone)).activeSession);
     assert.equal(Object.keys(now.answers).length,7);
     assert.deepEqual(second.errors,[]);
   }finally{await second.done()}
 });
 await run("semester-vollstaendig",{size:246,open:false,width:1440,height:900},async p=>{
   const id=historyKey(p.seed.id);
   // Make every item seen and correct in this isolated store.
   await p.addInitScript(id=>{
    const items=JSON.parse(localStorage.getItem(id)||"{}");
    for(const data of Object.values(items)){
      for(const state of Object.values(data.questionStats))Object.assign(state,{correct:1,wrong:0,firstCorrect:true,lastCorrect:true,confidence:"sure",markedForReview:false});
      for(const attempt of data.attempts)Object.assign(attempt,{wrongQuestionIds:[],score:100,points:attempt.total,correct:attempt.total});
      Object.assign(data,{bestScore:100,lastScore:100});
    }
    if(Object.keys(items).length)localStorage.setItem(id,JSON.stringify(items));
   },id);
   await visit(p,"/","main [data-next]");
   await checkText(p,/Alle Fragen bearbeitet/);
   await save(p,"semester-fertig");
   await main(p).locator("[data-next]").click();await p.waitForURL("**/train");
   await checkText(p,/Kurztraining|Vorlesung|Runde/);
   return {sets:Object.keys(await local(p)).length};
 });
 await run("pdf-echt",{open:false},async p=>{
   const endpoint=dataPath+"/export/";
   for(const kind of ["questions","solutions","review"]){
     const result=await p.request.fetch(base+endpoint+kind+"-pdf",{method:kind==="review"?"POST":"GET"});
     assert.equal(result.status(),401);
   }
   const file=await p.request.get(base+endpoint+"questions-pdf",{headers:{authorization:"Bearer ux-"+p.seed.id}});
   assert.equal(file.status(),200);pdfBytes(await file.body());
   assert.match(file.headers()["cache-control"],/no-store/);
   await visit(p,"quiz");await p.keyboard.press("a");await end(p);
   const sizes={};
   if(process.env.UX_TRACE){
     p.on("response",r=>{if(r.url().includes("export"))console.log("PDF",r.url(),r.status())});
     p.on("download",d=>console.log("Download",d.suggestedFilename()));
     p.context().on("page",page=>console.log("Popup",page.url()));
     await p.evaluate(()=>document.body.addEventListener("click",e=>{
       console.log("EVENT",e.target.download||e.target.tagName,e.target.innerText?.slice(0,48),e.clientY,scrollY)
     }));
   }
   for(const [kind,name] of [["review","Auswertung als PDF"],["solutions","Lösungen als PDF"]]){
     const button=btn(p,name);
     await button.scrollIntoViewIfNeeded();
     await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const geometry=await button.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
       return {hit:el.contains(hit),label:hit?.innerText?.slice(0,40),top:r.y,height:r.height,scroll:scrollY}});
     assert.ok(geometry.hit,JSON.stringify(geometry));
     const waiting=p.waitForEvent("download",{timeout:10000});
     await button.tap();
     if(process.env.UX_TRACE){await p.waitForTimeout(900);console.log("Reporting",kind,p.url(),await p.locator(".review-export-actions").innerText(),p.errors)}
     const download=await waiting;
     const raw=fs.readFileSync(await download.path());
     assert.match(download.suggestedFilename(),/\.pdf$/);pdfBytes(raw);
     sizes[kind]=raw.length;
     await checkText(p,/PDF-Download gestartet/);
   }
   let downloads=0;p.on("download",()=>downloads++);
   for(const [statusCode,text] of [[200,/unvollständig/],[403,/Freigabe/],[503,/erneut/]]){
     await p.route("**/export/solutions-pdf",r=>r.fulfill({status:statusCode,contentType:"application/pdf",body:"%PDF-1.5"}),{times:1});
     // Separate intentional retries from the operating system's double-tap gesture.
     await p.waitForTimeout(420);
     await btn(p,"Lösungen als PDF").tap();await p.locator(".review-export-actions [role=alert]").filter({hasText:text}).waitFor();
     assert.equal(await p.getByText("PDF-Download gestartet.").count(),0);
   }
   assert.equal(downloads,0);
   return sizes;
 });
 for(const mode of ["practice","short"]){
  await run("tagesrunde-"+mode,{size:0},async p=>{
   const bank=[target,...pool];
   let day={day:"2026-12-25",grants:[]};
   const calls=[];
   await p.route("**/api/plus",r=>{
     const req=r.request();
     const reply=extra=>r.fulfill({json:{mode:"free",...publicDay(day),...extra}});
     if(req.method()!=="POST")return reply({});
     const data=req.postDataJSON();calls.push(data.kind);
     const grant=day.grants.find(g=>g.id===data.target);
     if(data.kind==="open")return reply({assessment:renderGrant(grant,bank)});
     if(data.kind==="finish"){grant.finished=true;return reply({})}
     day=grantDay(day,bank,data.kind,data.target,data.attempt);return reply({id:day.grants[0].id});
   });
   const isPractice=mode==="practice";
   await visit(p,isPractice?url.detail:"train","main h1");
   await btn(p,isPractice?"Übungsrunde starten":"5 zufällige Fragen starten").click();
   await status(p,1);
   const n=isPractice?target.questions.length:5;
   assert.equal(await p.locator("[role=progressbar]").first().getAttribute("aria-valuemax"),String(n));
   assert.equal(day.grants[0].kind,mode);
   if(isPractice)assert.equal(day.grants[0].target,target.id);
   await p.keyboard.press("a");await p.waitForTimeout(350);
   const id=day.grants[0].id;
   const first=(await history(p,id)).activeSession;
   await visit(p,"/","main [data-next]");
   await main(p).locator("[data-next]").click();await status(p);
   await p.waitForTimeout(350);
   compare((await history(p,id)).activeSession,first);
   await end(p);
   await p.waitForTimeout(400);
   assert.ok(day.grants[0].finished);
   assert.equal(calls.filter(c=>c===mode).length,1);
   assert.equal(calls.filter(c=>c==="finish").length,1);
   await visit(p,"train","main h1");await checkText(p,isPractice?/0 von 1 übrig/:/4 von 5 übrig/);
   return {mode,n,calls};
  });
 }
}).catch(e=>{console.error(e);process.exitCode=1});
