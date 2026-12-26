const {assert,visit,main,body,btn,byText,checkText,historyKey,history,save,target,dataPath,hasOverflow,status,suite,local,url,origins,engine}=require("./browser.cjs");
const A=".question-option",K=".kprim-toggle-group",title=".quiz-question-title";
const [first,second,third,fourth]=target.questions;
const single="?quick=single&"+[first,second,third,fourth].map(q=>"question="+q.id).join("&");
const route="/quiz/"+target.id;
const pressed=async loc=>await loc.getAttribute("aria-pressed")==="true";
const submit=async p=>{
  const menu=p.locator("details.quiz-session-options");
  if(!await menu.evaluate(e=>e.open))await menu.locator("summary").click();
  await btn(p,"Jetzt abgeben").click();
  const end=btn(p,"Übung abgeben");
  await end.waitFor();await end.evaluate(e=>{e.click();e.click()});
  await p.locator(".result-score").waitFor();
};
const answerA=async(p,q,correct)=>{
 const option=q.options.find(o=>o.correct===correct);
 const buttons=p.locator(A);
 const found=(await buttons.locator(".question-option-copy>span").allInnerTexts()).findIndex(t=>t===option.text);
 assert.ok(found>=0,"option from lecture");
 await buttons.nth(found).tap();
 assert.ok(await pressed(buttons.nth(found)));
};
const settings=async p=>p.locator("details.quiz-session-options summary").click();
const cloud=async p=>(await (await fetch(origins[1]+"/state",{headers:{authorization:"Bearer ux-"+p.seed.id}})).json()).rows.find(x=>x.assessment_id===target.id)?.progress;
const waitForSync=async p=>p.locator(".learn-sync[data-state=synced]").waitFor({timeout:13500});

suite("quiz",async run=>{
 await run("eingaben-offline",{open:false,size:200},async p=>{
   await visit(p,"quiz");
   const buttons=p.locator(A);
   for(const key of ["a","b","c","d","e"]){
     const index=key.charCodeAt(0)-97;
     await p.keyboard.press(key);assert.ok(await pressed(buttons.nth(index)));
     await p.keyboard.press(key);assert.equal(await pressed(buttons.nth(index)),false);
   }
   await buttons.first().tap();assert.ok(await pressed(buttons.first()));
   await buttons.first().tap();assert.equal(await pressed(buttons.first()),false);
   await p.locator(".learn-strike").first().tap();
   assert.equal(await buttons.first().getAttribute("data-excluded"),"true");
   await p.locator(".learn-strike").first().tap();
   const mark=p.locator(".atlas-quiz-review-button");
   const marked=await pressed(mark);
   await mark.tap();assert.equal(await pressed(mark),!marked);
   if(marked)await mark.tap();
   assert.ok(await pressed(p.locator(".atlas-quiz-review-button")));
   const selected=await buttons.nth(2).locator(".question-option-copy>span").innerText();
   await buttons.nth(2).tap();
   await p.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
   const current=(await history(p)).activeSession;
   assert.equal(current.answers[first.id].selected,first.options.find(o=>o.text===selected).id);
   assert.ok((await history(p)).questionStats[first.id].markedForReview);
   await p.reload();await status(p,1);
   assert.equal(await buttons.nth(2).locator(".question-option-copy>span").innerText(),selected);
   assert.ok(await pressed(buttons.nth(2)));
   await p.context().setOffline(true);
   await buttons.nth(3).tap();
   await btn(p,"Unsicher").tap();
   await btn(p,"Lösung zeigen").tap();await checkText(p,/Begründung der richtigen Antwort/);
   await p.waitForTimeout(255);await btn(p,"Weiter").tap();await status(p,2);
   const firstRow=p.locator(K).first().locator("button");
   for(const expected of [0,1,-1]){
     await p.keyboard.press("a");
     assert.equal(await firstRow.evaluateAll(els=>els.findIndex(e=>e.getAttribute("aria-pressed")==="true")),expected);
   }
   await firstRow.nth(1).tap();await firstRow.nth(0).tap();await firstRow.nth(0).tap();
   assert.equal(await pressed(firstRow.nth(0)),false);
   await firstRow.nth(1).tap();
   await p.evaluate(()=>{Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});document.dispatchEvent(new Event("visibilitychange"))});
   const hidden=(await history(p)).activeSession;
   assert.equal(hidden.currentQuestionIndex,1);
   assert.equal(hidden.confidenceByQuestion[first.id],"unsure");
   assert.equal(hidden.answers[second.id].kprim[hidden.optionOrder[second.id][0]],false);
   await p.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event("visibilitychange"))});
   await p.waitForTimeout(2680);
   assert.equal(await p.locator(".learn-sync").first().getAttribute("data-state"),"offline");
   await save(p,"offline");
   await p.context().setOffline(false);
   await p.evaluate(()=>window.dispatchEvent(new Event("online")));
   await waitForSync(p);
   const remote=(await cloud(p)).activeSession;
   for(const key of ["questionOrder","optionOrder","answers","confidenceByQuestion","currentQuestionIndex"])assert.deepEqual(remote[key],hidden[key]);
   await p.reload();await status(p,2);
   assert.ok(await pressed(firstRow.nth(1)));
   return {size:200,position:2,verified:["pagehide","offline","visibilitychange","cloud","reload"]};
 });
 await run("doppelklick-dialog",{open:false},async p=>{
   await visit(p,"quiz");await p.keyboard.press("a");
   const before=await p.locator(A).first().getAttribute("aria-pressed");
   await p.locator(".learn-tools button").first().click();
   await p.getByRole("dialog",{name:/Fragenübersicht/}).waitFor();
   await p.keyboard.press("b");await p.keyboard.press("Escape");await p.waitForTimeout(450);
   assert.equal(await p.locator(A).first().getAttribute("aria-pressed"),before);
   await p.evaluate(()=>{const n=document.createElement("textarea");n.id="ux-test";document.querySelector("main").append(n);n.focus()});
   await p.keyboard.type("bec");await p.keyboard.press("Enter");
   assert.equal(await p.locator(A).first().getAttribute("aria-pressed"),before);assert.equal(await p.locator(".quiz-feedback").count(),0);
   await p.locator("#ux-test").evaluate(e=>e.remove());
   await p.locator(".quiz-action-buttons .btn-primary").dblclick({delay:25});
   await checkText(p,/Begründung der richtigen Antwort/);await status(p,1);
   await p.waitForTimeout(280);
   await p.locator(".quiz-action-buttons .btn-primary").evaluate(e=>{e.click();e.click()});
   await status(p,2);await p.waitForTimeout(315);
   assert.equal(await p.locator(".quiz-feedback").count(),0);
   await settings(p);await btn(p,"Prüfung").click();await checkText(p,/Quizmodus wechseln/);await btn(p,"Weiter üben").click();await status(p,2);
 });
 const results={};
 for(const mode of ["training","exam"]){
  await run("auswertung-"+mode,{size:0,open:false,motion:"reduce"},async p=>{
    let recentWrite=0;
    await p.route("**/rest/v1/user_progress?*",async r=>{
      if(["POST","PATCH"].includes(r.request().method())){
        recentWrite=Date.now();await new Promise(resolve=>setTimeout(resolve,1300));
      }
      await r.continue().catch(()=>{});
    });
    await visit(p,route+single+"&mode="+mode,title);
    const training=mode==="training";
    const next=async n=>{
      if(training){
        await btn(p,"Lösung zeigen").tap();await p.locator(".quiz-feedback").waitFor();await p.waitForTimeout(280);
        if(n===1){
          const rect=await p.locator(".quiz-feedback").boundingBox();assert.ok(rect.y>=0&&rect.y<720);
          const chosen=await p.locator(".question-option[aria-pressed=true]").innerText();assert.match(chosen,/Deine Antwort ist richtig/);
          const panel=p.locator(".question-explanation-panel details[open]").first();
          assert.ok((await panel.innerText()).includes(first.structuredExplanation.correctReasoning.slice(0,24)));
          await save(p,"aufgeloest");
        }
      }else{
        assert.equal(await p.locator(".quiz-feedback,.question-explanation-panel,.is-correct,.is-wrong").count(),0);
        assert.doesNotMatch(await body(p),/Richtige Antwort|Grundidee|Deine Antwort ist richtig/);
      }
      await btn(p,"Weiter").tap();await status(p,n+1);
    };
    await answerA(p,first,true);if(training)await btn(p,"Geraten").tap();await next(1);
    const group=p.locator(".kprim-option");
    for(let i=0;i<4;i++){
      const text=(await group.nth(i).locator(":scope > span").innerText()).trim();
      const original=second.options.find(o=>o.text===text);assert.ok(original,text);
      const correct=original===second.options[0]?!original.correct:original.correct;
      await group.nth(i).locator("button").nth(correct?0:1).tap();
    }
    if(training)await btn(p,"Unsicher").tap();
    await next(2);await answerA(p,third,false);
    if(training)await btn(p,"Sicher").tap();
    await next(3);
    const start=Date.now();await submit(p);
    const elapsed=Date.now()-start;
    const progress=await history(p);
    assert.equal(progress.attempts.length,1);
    const a=progress.attempts[0],summary={points:a.points,maxPoints:a.maxPoints,score:a.score,correct:a.correct,partial:a.partial,incorrect:a.incorrect,open:a.open};
    assert.deepEqual(summary,{points:1.5,maxPoints:4,score:38,correct:1,partial:1,incorrect:1,open:1});
    assert.equal(a.mode,mode);
    assert.equal(a.answers[first.id].selected,first.options.find(x=>x.correct).id);
    assert.equal(a.questionResults[1].status,"partial");
    assert.equal(a.questionResults[1].points,0.5);
    results[mode]=a.answers;
    if(results.exam&&results.training)assert.deepEqual(results.exam,results.training);
    assert.notEqual(await p.locator(".learn-sync").first().getAttribute("data-state"),"synced");
    await btn(p,/Teilrichtig 1/).click();
    assert.equal(await p.locator(".review-question-card").count(),1);
    assert.match(await p.locator(".review-question-card").first().innerText(),/Frage 2/);
    await p.locator(".result-question").first().click();
    assert.equal(await p.locator(".review-kprim-option").count(),4);
    await p.locator(".result-insights button").first().evaluate(el=>{el.closest("details").open=true;el.click()});
    assert.ok(await p.locator(".review-question-card").count());
    await waitForSync(p);assert.ok(recentWrite);
    assert.equal((await cloud(p)).attempts.length,1);
    await checkText(p,/Vorher/);await checkText(p,/Jetzt/);
    await save(p,"auswertung-"+mode,true);
    if(training){
      await btn(p,/Unsicher oder geraten 2/).click();assert.equal(await p.locator(".review-question-card").count(),2);
      await btn(p,"2 unsichere Fragen üben").click();await status(p,1);
      assert.equal(await p.locator("[role=progressbar]").first().getAttribute("aria-valuemax"),"2");
      assert.equal(await p.locator(title).innerText(),first.stem);
    }
    return {...summary,elapsed,cloudDelay:1300};
  });
 }
 await run("journal",{open:true},async p=>{
   await visit(p,"journal",".journal-heading");
   const header=p.locator(".journal-heading").filter({hasText:"Herzmetabolismus"}).first();
   await header.click();const group=header.locator("..");await group.locator(".journal-item").first().waitFor();
   const count=await group.locator(".journal-item").count();assert.equal(count,4);
   const action=group.locator(".journal-topics button").first();
   assert.doesNotMatch(await action.innerText(),/J2|KV16|Block 1/);
   await action.click();
   const filtered=await group.locator(".journal-item").count();assert.ok(filtered>0&&filtered<=count);
   await p.waitForFunction(()=>document.activeElement.classList.contains("journal-item"),null,{timeout:1500});
   await save(p,"journal");
   await group.getByRole("link",{name:/Frage erneut üben/}).first().click();
   await status(p,1);await p.waitForTimeout(300);
   const before=await p.locator(title).innerText();
   const answer=p.locator(".question-option,.kprim-toggle-group button").first();
   await answer.click();await p.reload();await status(p);
   assert.equal(await p.locator(title).innerText(),before);
   assert.ok(await pressed(answer),"restore the journal draft without replacing the lecture");
   const orig=(await history(p)).activeSession;
   assert.equal(orig.currentQuestionIndex,7);assert.equal(orig.questionOrder.length,20);
   return {count,filtered};
 });
 await run("speicher-voll",{open:false,size:0},async p=>{
   await visit(p,"quiz");await p.keyboard.press("a");
   await p.evaluate(()=>{
     const prev=Storage.prototype.setItem;
     Storage.prototype.setItem=function(k,...args){if(k.startsWith("atlas-assessment-progress-v1"))throw new DOMException("Full","QuotaExceededError");return prev.call(this,k,...args)};
     window.undo=()=>Storage.prototype.setItem=prev;
   });
   await p.locator(".learn-sync[data-state=failed]").waitFor();
   await settings(p);await btn(p,"Jetzt abgeben").click();await btn(p,"Übung abgeben").click();
   await checkText(p,/Runde konnte nicht gespeichert werden/);
   assert.equal(await p.locator(".result-score").count(),0);
   await p.evaluate(()=>window.undo());await btn(p,"Erneut versuchen").first().click();
   await p.locator(".result-score").waitFor();assert.equal((await history(p)).attempts.length,1);
 });
}).catch(e=>{console.error(e);process.exitCode=1});
