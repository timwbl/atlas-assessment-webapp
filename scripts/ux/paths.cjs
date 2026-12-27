const {assert,origins,visit,search,result,main,body,btn,byText,checkText,historyKey,history,save,target,dataPath,hasOverflow,status,suite,local}=require("./browser.cjs");

async function filterBlockOne(p){
  await btn(p,"Filter").click();
  await p.getByRole("combobox",{name:"Block auswählen"}).click();
  await p.getByRole("option",{name:/2\. Jahr · Block 1/}).click();
  await btn(p,"Filter").click();
}

suite("lernwege",async run=>{
 for(const [w,h] of [[390,844],[1440,900]]){
  await run("KV16-"+w,{width:w,height:h},async p=>{
    const requests=[];
    p.on("request",r=>{const {pathname,search}=new URL(r.url());if(pathname.startsWith("/api/assessments/"))requests.push(pathname+(pathname===dataPath?search:""))});
    await visit(p,"library");
    const input=p.locator(search);
    const initial=await input.boundingBox();assert.ok(initial.y>0&&initial.y<220);
    for(const q of ["KV16","kv16","KV 16"," KV 0016 ","KV-016"]){
      await input.fill(q);await p.locator(result).first().waitFor();
      const list=await p.locator("[data-exercise]").allInnerTexts();
      assert.equal(list.length,2,q);
      assert.match(list[0],/Block 1[\s\S]*Herzmetabolismus/);
      assert.match(list[1],/Block 2[\s\S]*Membrantransport II/);
    }
    assert.equal(requests.filter(u=>u===dataPath).length,0);
    await input.fill("KV15");await checkText(p,/KV14\/15/);
    await input.fill("kv14/15");await checkText(p,/KV14\/15/);
    await input.fill("KV0012345");await checkText(p,/Keine Übung passt/);
    await btn(p,"Suche löschen").click();
    await filterBlockOne(p);
    await input.fill("KV 16");await p.locator(result).waitFor();assert.equal(await p.locator("[data-exercise]").count(),1);
    await input.fill("Membrantransport II");
    await btn(p,"In allen Blöcken suchen").click();
    await checkText(p,/Membrantransport II/);
    await input.fill("Herzmetabolismus");
    const prev=await p.locator(result).boundingBox();
    await p.locator(result).click();
    await p.locator("[data-lecture]").waitFor();
    assert.doesNotMatch(await body(p),/untertitel|\.pdf|Bearbeitungsbericht|KPRIM/i);
    assert.equal(requests.filter(s=>s===dataPath+"?view=menu").length,1,"one lecture menu");
    assert.ok(!requests.includes(dataPath),"no questions on the lecture menu");
    const link=p.locator("main a[href*='resume=1']").first();
    assert.ok(await link.isVisible());
    await p.goBack();await p.locator(result).waitFor();await p.waitForTimeout(220);
    assert.equal(await input.inputValue(),"Herzmetabolismus");
    assert.equal(await p.evaluate(()=>document.activeElement?.dataset.exercise),target.id);
    assert.ok(Math.abs((await p.locator(result).boundingBox()).y-prev.y)<4);
    await p.locator(result).press("Enter");
    await link.waitFor();await link.click();await status(p,8);
    assert.equal(await p.locator(".quiz-question-title").innerText(),target.questions[7].stem);
    await p.waitForTimeout(200);
    assert.equal(requests.filter(s=>s===dataPath).length,1,"one question request after starting the round");
    assert.equal(requests.filter(s=>s==="/api/assessments/summaries").length,1);
    return {y:initial.y,requests};
  });
 }
 await run("rotation-tastatur",{width:759,height:840},async p=>{
    await visit(p,"library");
    await filterBlockOne(p);
    await p.locator(search).tap();
    await p.locator(search).fill("KV 16");
    const boxes=[];
    for(const [width,height] of [[759,840],[760,900],[761,900],[1180,734],[820,1024],[390,430],[320,568],[1440,900],[2200,1200]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(150);
      const row=p.locator(result);
      assert.equal(await p.locator(search).inputValue(),"KV 16");
      assert.equal(await p.locator("[data-exercise]").count(),1);
      await btn(p,/Blockfilter entfernen/).waitFor();
      await hasOverflow(p);
      const box=await row.locator("[data-title]").boundingBox();assert.ok(box.y>0&&box.y+box.height<height);
      boxes.push([width,height,box.y,box.height]);
      if(width===390)await save(p,"tastatur-block");
      if(width===761)await save(p,"grenze-761");
    }
    await btn(p,/Blockfilter entfernen/).click();
    await p.setViewportSize({width:390,height:443});await p.locator(search).focus();await p.waitForTimeout(100);
    const bottom=await p.locator("[data-title]").last().evaluate(e=>e.getBoundingClientRect().bottom);
    assert.ok(bottom<=443,"second title "+bottom);
    await save(p,"tastatur");return {boxes,bottom};
 });
 await run("seite-und-fokus",{},async p=>{
    await visit(p,"library");
    await p.locator("[data-block-id=j2-block1]").click();
    await btn(p,/Alle 29 Übungen anzeigen/).click();await btn(p,"Weniger anzeigen").waitFor();
    const hit=p.locator("[data-exercise]").nth(7);const id=await hit.getAttribute("data-exercise");
    await hit.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
    await p.waitForTimeout(150);const before=await p.evaluate(()=>scrollY);
    await hit.click();await p.locator("[data-lecture]").waitFor();
    await p.getByRole("link",{name:"Zu den Übungen"}).first().click();
    await btn(p,"Weniger anzeigen").waitFor();await p.waitForTimeout(420);
    const after=await p.evaluate(()=>scrollY);
    assert.equal(await p.evaluate(()=>document.activeElement?.dataset.exercise),id);
    assert.ok(Math.abs(before-after)<6,"scroll "+before+" / "+after);
    assert.equal(await p.locator("[data-exercise]").count(),29);return {id,before,after};
 });
 await run("neu",{role:"new",size:0},async p=>{
   await visit(p,"/","[role=dialog],dialog");
   await btn(p,/2\. Studienjahr/).click();
   await btn(p,/3\. Fachsemester/).click();
   await btn(p,"Zu den Übungen").click();await p.locator(search).waitFor();
   await p.locator(search).fill("KV 16");await p.locator(result).click();await p.locator("[data-lecture]").waitFor();
   assert.equal(await p.locator("[role=dialog]:visible,dialog[open]").count(),0);
   await p.locator("main a[href*='mode=training']").first().click();await status(p);
   assert.ok(await btn(p,"Lösung zeigen").isVisible());
 });
 await run("semester",{open:false},async p=>{
    const writes=[];p.on("request",r=>{if(r.method()==="PUT"&&r.url().includes("/auth/v1/user"))writes.push(r.url())});
    await visit(p,"/assessments?semester=HS2025",search);
    await checkText(p,"1. Studienjahr · HS");
    await main(p).getByRole("combobox").first().click();
    await p.getByRole("option",{name:"1. Studienjahr · 2. Semester (FS)",exact:true}).click();await checkText(p,"1. Studienjahr · FS");
    await p.locator('nav a[href="/downloads"]:visible').first().click();await p.locator("main input[name=atlas-summary-download-search]").waitFor();
    await checkText(p,"1. Studienjahr · FS");
    await main(p).getByRole("link",{name:"Anki-Stapel"}).click();
    await p.locator("main input[name=atlas-anki-search]").waitFor();await checkText(p,"1. Studienjahr · FS");
    await p.locator('nav a[href^="/assessments"]:visible').first().click();
    await p.locator("[data-block-id=j1-block5]").first().waitFor();await checkText(p,"1. Studienjahr · FS");
    assert.equal(writes.length,0);
    await visit(p,"/assessments?year=year2&semester=HS2026",search);await checkText(p,"2. Studienjahr · HS");
    await p.locator(search).fill("KV 16");await p.locator(result).waitFor();
 });
 for (const [name,options,n,total] of [["kurz",{open:"short"},4,5],["tablet",{width:820,height:1180},8,20],["gross",{width:1728,height:1100,size:200},8,20]]){
   await run("fortsetzen-"+name,options,async p=>{
     await visit(p,"home");const next=main(p).locator("[data-next]");
     const text=await next.locator("..").innerText();assert.match(text,new RegExp("Frage "+n+" von "+total));assert.match(text,/KV16/);
     if(name==="kurz")await save(p,"kurz");
     await next.click();await status(p,n);
     assert.equal(await p.locator(".quiz-question-title").innerText(),target.questions[n-1].stem);
     assert.equal(await p.locator("[role=progressbar]").first().getAttribute("aria-valuemax"),String(total));
     return {actions:1,position:n,total};
   });
 }
 await run("laufende-schuetzen",{},async p=>{
   await visit(p,"/quiz/"+target.id+"?mode=exam","main h1");
   await checkText(p,/Laufende Runde ersetzen/);
   assert.equal(await p.locator(".quiz-question-title").count(),0);
   assert.equal((await history(p)).activeSession.currentQuestionIndex,7);
   await save(p,"schutz");
   await p.getByRole("link",{name:"Runde fortsetzen"}).first().click();
   await status(p,8);
 });
 for(const [kind,label] of [["wrong","Fehler wiederholen"],["weak","Unsichere Fragen"],["marked","Markierte Fragen"]]){
   await run("wiederholen-"+kind,{open:false},async p=>{
     await visit(p,"train","main a[href*='quick="+kind+"']");
     const link=main(p).getByRole("link",{name:new RegExp(label)}).first();
     assert.match(await link.innerText(),/10 Fragen üben/);
     const before=await local(p);
     const href=new URL(await link.getAttribute("href"),p.url());
     const id=decodeURIComponent(href.pathname.split("/").at(-1));
     await link.click();await status(p);await p.waitForTimeout(380);
     const saved=(await history(p,id)).activeSession;
     assert.equal(saved.questionOrder.length,10);assert.equal(saved.mode,"training");
     const ids=new Set();
     for(const pair of saved.questionOrder){
       const [source,q]=pair.split("::"),stat=before[source].questionStats[q];ids.add(source);
       assert.ok(kind==="wrong"?stat.lastCorrect===false:kind==="weak"?["guess","unsure"].includes(stat.confidence):stat.markedForReview);
     }
     assert.ok(ids.size>1);
     await p.reload();await status(p);await p.waitForTimeout(310);
     assert.deepEqual((await history(p,id)).activeSession.questionOrder,saved.questionOrder);
     await p.locator(".learn-sync[data-state=synced]").waitFor({timeout:11000});
     const state=await (await fetch(origins[1]+"/state",{headers:{authorization:"Bearer ux-"+p.seed.id}})).json();
     const remote=state.rows.find(s=>s.assessment_id===id).progress.activeSession;
     assert.deepEqual(remote.questionOrder,saved.questionOrder);
     assert.deepEqual(remote.optionOrder,saved.optionOrder);
     return {kind,sources:ids.size,size:10,cloud:true};
   });
 }
 await run("kein-verlauf",{size:0},async p=>{
   await visit(p,"/","main [data-next]");
   assert.match(await body(p),/erste Vorlesung/);assert.doesNotMatch(await body(p),/Letzter Fokus|Fehler wiederholen/);
   await main(p).locator("[data-next]").click();await p.locator(search).waitFor();await checkText(p,"2. Studienjahr · HS");
 });
 await run("leere-bloecke",{year:"year3",open:false},async p=>{
   await visit(p,"/assessments?year=year3","[data-block-id=j3-block1]");
   await checkText(p,/Noch keine Übungen/);
   assert.equal(await main(p).locator("[data-readiness],[data-exercise]").count(),0);
 });
}).catch(e=>{console.error(e);process.exitCode=1});
