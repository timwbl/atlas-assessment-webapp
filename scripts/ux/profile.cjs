const {client,launch,after,origins,url,search,log,selectors}=require("./lab.cjs");
const profileOrigin=origins[after?5:4];
const runs=[];
async function main(){
 const b=await launch(false);
 try{
 for(const [route,sizes] of [["home",[12]],["library",[12]],["quiz",[0,12,200]]]){
  for(const size of sizes){
   const p=await client(b,{size,open:route==="home"});
   await p.addInitScript(()=>{
    const commits=window.__commits=[];
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__={supportsFiber:true,renderers:new Map(),inject(r){this.renderers.set(1,r);return 1},onCommitFiberUnmount(){},
      onCommitFiberRoot(id,root){commits.push({time:performance.now(),ms:root.current.actualDuration,base:root.current.treeBaseDuration})}};
   });
   const cd=await p.context().newCDPSession(p);
   await p.coverage.startCSSCoverage();
   await cd.send("Profiler.enable");await cd.send("Profiler.start");
   await p.goto(profileOrigin+url[route],{waitUntil:"domcontentloaded"});await p.locator(selectors[route]).first().waitFor();
   await p.waitForTimeout(450);
   const initial=await p.evaluate(()=>window.__commits.splice(0));
   if(route==="quiz"){
    for(let i=0;i<30;i++)await p.keyboard.press("a");
    for(let i=0;i<30;i++)await p.locator(".atlas-quiz-review-button").click();
   }
   if(route==="library")for(let i=0;i<30;i++)await p.locator(search).fill(i%2?"KV16":"Herzmetabolismus");
   const {profile}=await cd.send("Profiler.stop");
   const css=await p.coverage.stopCSSCoverage();
   const data=await p.evaluate(()=>({commits:window.__commits,resources:performance.getEntriesByType("resource").filter(r=>r.name.includes(".js")||r.name.includes("summaries")).map(r=>[r.name.split("/").at(-1),Math.round(r.startTime),Math.round(r.responseEnd)])}));
   const entry={route,size,initial,...data,hot:profile.nodes.filter(n=>n.hitCount>0).sort((a,b)=>b.hitCount-a.hitCount).slice(0,30).map(n=>[n.callFrame.functionName,n.hitCount,n.callFrame.url.split("/").at(-1)]),
     css:css.map(s=>({name:s.url.split("/").at(-1),total:s.text.length,used:s.ranges.reduce((n,r)=>n+r.end-r.start,0)}))};
   runs.push(entry);log("profil",runs);console.log(route,size,initial.length,initial.reduce((n,c)=>n+c.ms,0),data.commits.length,entry.hot.slice(0,3));
   await p.done();
  }
 }
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
