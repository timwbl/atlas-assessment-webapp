const {launch,client,shot,visit,log,after,target,search,result,base}=require("./lab.cjs");
const points=[];
async function capture(p,name,full=false){
  const view=await p.evaluate(({search,result})=>{
    const y=s=>{let e=document.querySelector(s);return e?Math.round(e.getBoundingClientRect().y+scrollY):null};
    return {title:document.title,height:document.body.scrollHeight,top:scrollY,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
      search:y(search),first:y('main a[href*="/assessment/"] h3, main [data-exercise]'),hit:y(result+" h3,"+result+" [data-title],"+result),
      hitTitle:y(result+" h3,"+result+" [data-title]"),primary:y("main a.btn-primary,main [data-next],main button.btn-primary"),
      option:y(".question-option,.kprim-toggle-group button"),results:Array.from(document.querySelectorAll('main a[href*="/assessment/"]')).slice(0,8).map(e=>e.getAttribute("href")),
      visible:document.body.innerText.slice(0,2500),dialogs:[...document.querySelectorAll("dialog[open]")].map(d=>d.getAttribute("aria-label"))};
  },{result,search});
  points.push({name,...view,errors:p.errors.slice()});log("wege",points);
  console.log(name,view.search,view.first,view.hitTitle,view.option,view.overflow,view.dialogs,view.results.length,p.errors.length);
  await shot(p,name,full);
}
async function main(){
  const b=await launch();
  try{
    for(const [label,width,height] of [["mobil",390,844],["desktop",1440,900],["referenz",1512,862]]){
      const p=await client(b,{width,height,block:width>760});
      if(label!=="referenz"){
        await visit(p,"home");await capture(p,label+"-start");
        await visit(p,"resume");await capture(p,label+"-fortsetzen");
      }
      await visit(p,"library");
      await capture(p,label+"-uebungen");
      if(after && width>760) {
        await p.locator(search).first().fill("KV 16");
        await p.waitForTimeout(190);await capture(p,label+"-alle-kv-16");
        await p.locator(search).first().fill("");
        await p.getByRole("button",{name:/^Block 1\b/}).first().click();
        await p.waitForTimeout(100);await capture(p,label+"-block1");
      }
      for(const [term,key] of [["KV 16","kv-16"],["KV16","kv16"],["Herzmetabolismus","thema"]]){
        await p.locator(search).first().fill(term);
        await p.waitForTimeout(190);
        await capture(p,label+"-"+key);
        if(term==="KV16")await shot(p,label+"-kv16-ganz",true);
      }
      if(label==="referenz"){await p.done();continue}
      if(await p.locator(result).count()){
        await p.locator(result).first().click();await p.waitForTimeout(500);
        await p.goBack();await p.waitForTimeout(400);await capture(p,label+"-zurueck");
      }
      await p.done();
      const d=await client(b,{width,height,open:false});
      for(const [path,name] of [["detail","vorlesung"],["quiz","quiz"],["train","training"],["progress","fortschritt"],["journal","journal"],["downloads","unterlagen"],["anki","anki"],["alt","altfragen"],["settings","einstellungen"]]){
        await visit(d,path,undefined,450);
        await capture(d,label+"-"+name);
        if(path==="quiz"){
          await d.keyboard.press("A");await d.keyboard.press("Enter");await d.waitForTimeout(250);
          await capture(d,label+"-feedback",true);
          await d.locator("details.quiz-session-options summary").first().click();
          await d.getByRole("button",{name:"Jetzt abgeben",exact:true}).first().click();
          await d.getByRole("button",{name:/^(Übung|Runde) abgeben$/}).first().click();
          await d.waitForTimeout(1150);await capture(d,label+"-resultat");
        }
      }
      await d.done();
    }
    for(const [role,opts,route] of [["gast",{role:"guest",size:0},"/"],["ankigast",{role:"guest",size:0},"/downloads/anki"],["neu",{role:"new",size:0},"/"],["leer",{size:0},"/"],["admin",{role:"admin"},"/"],["abgelehnt",{role:"denied"},"/altfragen"],["bewilligt",{role:"approved"},"/altfragen"],["ekp",{year:"year4"},"/assessments?year=year4"],["j1",{year:"year1"},"/assessments"],["umfangreich",{size:200},"/"],["plus",{role:"plus"},"/"],["frei",{role:"free"},"/"]]){
      const p=await client(b,{...opts,width:role==="admin"?1250:390});
      if(["plus","free"].includes(opts.role))await p.route("**/api/plus",r=>r.fulfill({json:{mode:opts.role,approved:false,day:"2026-12-25",rounds:[]}}));
      await p.goto(route,{waitUntil:"domcontentloaded"});await p.waitForTimeout(1150);
      await capture(p,"konto-"+role);await p.done();
    }
  }catch(e){for(const c of b.contexts())for(const p of c.pages())console.log(p.url(),(await p.locator("body").innerText()).slice(0,950),p.errors);throw e}
  finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
