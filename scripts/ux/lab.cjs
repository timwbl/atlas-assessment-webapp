const {install,origins,target}=require("./fixture.cjs");
const { launchBrowser } = require("../test-browser.cjs");
const path=require("node:path"),fs=require("node:fs");
const after=process.argv.includes("--after");
const phase=after?"nachher":"vorher";
const base=origins[after?(process.env.UX_PORT==="49386"?6:process.env.UX_PORT==="49385"?5:2):0];
const out=path.resolve(process.env.UX_OUTPUT||"../outputs/ATLAS-UX");
for(const name of [phase,"messungen","protokolle"])fs.mkdirSync(path.join(out,name),{recursive:true});
const url={home:"/",library:"/assessments",detail:"/assessment/"+target.id,quiz:"/quiz/"+target.id+"?mode=training",resume:"/quiz/"+target.id+"?resume=1",
  train:"/train",progress:"/progress",journal:"/progress/journal",settings:"/settings",downloads:"/downloads",anki:"/downloads/anki",alt:"/altfragen"};
const result='main a[href*="/assessment/'+target.id+'"]',search='main input[type=search]';
const selectors={home:'main a[href*="resume=1"]',library:search,detail:'main a[href*="/quiz/"]',quiz:'.question-option,.kprim-toggle-group button',resume:'.question-option,.kprim-toggle-group button'};
const log=(name,value)=>fs.writeFileSync(path.join(out,"messungen",phase+"-"+name+".json"),JSON.stringify(value,null,2));
async function launch(wk=process.argv.includes("--webkit")){
  return wk ? launchBrowser("webkit") : launchBrowser("chromium", {channel:"chrome",args:["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
}
async function getSeed(options={}){
  const res=await fetch(origins[1]+"/seed",{method:"POST",body:JSON.stringify(options)});
  if(!res.ok)throw Error("fixture error "+res.status);
  return res.json();
}
async function client(browser,options={}){
  const {width=390,height=844,theme="light",sw=false,motion="no-preference",seed=await getSeed(options)}=options;
  const context=await browser.newContext({viewport:{width,height},baseURL:base,timezoneId:"Europe/Zurich",locale:"de-CH",
    reducedMotion:motion,hasTouch:width<1024,isMobile:options.mobile??width<1024,deviceScaleFactor:options.dpr||1,colorScheme:theme,
    serviceWorkers:sw?"allow":"block"});
  await context.addInitScript(install,seed);
  const p=await context.newPage();
  if(options.date)await p.clock.setFixedTime(new Date(options.date));
  p.setDefaultTimeout(7000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("request",r=>{if(r.url().startsWith("http")&&!origins.includes(new URL(r.url()).origin))errors.push("Unexpected host: "+new URL(r.url()).hostname)});
  p.seed=seed;p.errors=errors;p.done=()=>context.close();
  return p;
}
async function shot(p,name,fullPage=false){
  await p.screenshot({path:path.join(out,phase,name+".png"),fullPage,animations:"disabled"});
}
async function visit(p,route,selector=selectors[route],settle=320){
  await p.goto(url[route]||route,{waitUntil:"domcontentloaded",timeout:25000});
  await p.locator(selector||"main").first().waitFor({state:"visible",timeout:11000});
  await p.waitForTimeout(settle);
}
module.exports={fs,path,phase,base,out,url,selectors,search,result,client,launch,getSeed,visit,shot,log,after,target,origins};
