// Take the same public entry as the reviewer, without pre-seeding the browser context.
const {assert,launch,origins,engine,status,save,btn,log,target,search,main,body}=require("./browser.cjs");
(async()=>{
  const browser=await launch(),entries=[];
  try{
    const p=await browser.newPage({baseURL:origins[3],viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:"de-CH"});
    p.setDefaultTimeout(8000);
    const issues=[];
    p.on("pageerror",e=>issues.push(e.message));
    const unavailable=[];
    p.on("response",r=>{
      const endpoint=new URL(r.url()).pathname;
      // ATLAS_BILLING_MODE=off deliberately returns 404 for the optional offer.
      if(endpoint==="/api/billing/christmas" && r.status()===404 && r.request().method()==="GET")
        unavailable.push(endpoint);
      else if(r.status()>=400)issues.push(r.status()+" "+endpoint);
    });
    p.on("request",r=>{if(r.url().startsWith("http")&&![origins[1],origins[3]].includes(new URL(r.url()).origin))issues.push("other host")});
    for(const key of ["","?konto=kurz","?seite=suche","?seite=training","?konto=neu","?konto=gast"]){
      await p.goto("/demo"+key,{waitUntil:"domcontentloaded"});
      if(!key||key.includes("kurz")){
        const n=key?4:8;
        const primary=main(p).locator("[data-next]");
        await primary.waitFor();
        assert.match(await body(p),new RegExp("Frage "+n+" von "+(key?5:20)));
        await primary.tap();await status(p,n);
        assert.equal(await p.locator(".quiz-question-title").innerText(),target.questions[n-1].stem);
      }else if(key.includes("suche")){
        const input=p.locator(search);await input.fill("KV 16");
        await p.getByText(/Membrantransport II/).first().waitFor();
        assert.equal(await p.locator("main [data-exercise]").count(),2);
        await save(p,"demo-suche");
      }else if(key.includes("training")){
        await main(p).locator('a[href*="quick=weak"]').first().tap();await status(p);
        assert.equal(await p.locator('[role=progressbar]').first().getAttribute("aria-valuemax"),"10");
      }else if(key.includes("neu")){
        await p.getByRole("dialog").first().waitFor();
      }else{
        await p.locator("input[type=password]").first().waitFor();
        await p.getByRole("link",{name:/Anki-Stapel ohne Anmeldung/}).click();
        await p.waitForURL("**/downloads/anki");await p.waitForTimeout(340);
      }
      entries.push({key,issues:issues.splice(0),billingOff:unavailable.splice(0)});
      console.log(key||"Übersicht",entries.at(-1));
      log("demo-"+engine,entries);
    }
    assert.ok(entries.every(e=>!e.issues.length));
  }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
