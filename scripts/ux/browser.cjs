const {launch,client,visit,shot,log,url,target,search,result,base,origins,fs,path,out,getSeed}=require("./lab.cjs");
const assert=require("node:assert/strict");
const webkit=process.argv.includes("--webkit"), engine=webkit?"webkit":"chrome";
if(!process.argv.includes("--after"))throw Error("These tests target --after only");
const main=p=>p.locator("main").first();
const body=p=>main(p).innerText();
const btn=(p,name)=>p.getByRole("button",{name,exact:true}).first();
const link=(p,name)=>p.getByRole("link",{name,exact:true}).first();
const byText=(p,re)=>p.getByText(re).first();
const checkText=async(p,re)=>byText(p,re).waitFor({state:"visible"});
const historyKey=id=>"atlas-assessment-progress-v1:ekp:"+id;
const local=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||"{}"),historyKey(p.seed.id));
const history=async(p,id=target.id)=>(await local(p))[id];
const save=async(p,name,full=false)=>shot(p,engine+"-"+name,full);
const dataPath="/api/assessments/"+target.id;
const hasOverflow=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"horizontal overflow");
const status=async(p,n=1)=>p.locator('[role=progressbar][aria-valuenow="'+n+'"]').first().waitFor({state:"visible"});
const safeClick=async elem=>{await elem.waitFor({state:"visible"});await elem.click()};
const suite=async(name,define)=>{
 const b=await launch(webkit),results=[];
 const list=process.env.UX_CASES?.split(",");
 const run=async(label,options,check)=>{
   if(list&&!list.some(token=>label.includes(token)))return;
   const p=await client(b,options);
   const time=Date.now();
   if(process.env.UX_TRACE){
     p.on("requestfailed",r=>console.log("Failed",Date.now()-time,r.method(),new URL(r.url()).pathname,r.failure()));
     p.on("pageerror",e=>console.log("Error",Date.now()-time,e.message));
     p.on("console",m=>{if(m.type()=== "error"||m.text().startsWith("EVENT"))console.log("Console",Date.now()-time,m.text().slice(0,220))});
     await p.addInitScript(()=>["visibilitychange","pagehide","pageshow"].forEach(evt=>window.addEventListener(evt,()=>console.log("EVENT",evt,document.visibilityState))));
   }
   const entry={label,pass:false};
   p.on("dialog",d=>d.dismiss());
   await p.route("**/*",r=>{
     const address=new URL(r.request().url());
     if(["data:","blob:"].includes(address.protocol)||origins.includes(address.origin))return r.continue();
     return r.abort();
   });
   try{
     const result=await check(p);
     await hasOverflow(p);
     assert.deepEqual(p.errors,[],"browser exception: "+JSON.stringify(p.errors));
     Object.assign(entry,{pass:true,result});
   }catch(e){
     entry.error=String(e.stack||e).slice(0,700);
     entry.state=(await body(p).catch(()=>"")).slice(0,540);
     entry.js=p.errors.slice(0,5);
     console.error(entry.error,entry.state,entry.js);
     await save(p,"fehler-"+label).catch(()=>{});
     process.exitCode=1;
   } finally{
     entry.ms=Date.now()-time;
     results.push(entry);console.log(label,entry.pass?"OK":"FAIL",entry.ms);
     log(name+"-"+engine+(list?"-probe":""),results);
     await p.done();
   }
 };
 try{await define(run)}finally{await b.close()}
};
module.exports={assert,launch,client,visit,shot,log,url,target,search,result,base,origins,fs,path,out,getSeed,engine,webkit,main,body,btn,link,byText,checkText,historyKey,local,history,save,dataPath,hasOverflow,status,safeClick,suite};
