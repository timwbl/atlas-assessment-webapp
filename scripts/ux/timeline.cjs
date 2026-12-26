const {launch,client,url,log}=require("./lab.cjs");
(async()=>{
  const port=Number(process.env.UX_PORT||49382);
  if (![49382,49384,49385,49386].includes(port)) throw Error("Use an isolated lab port");
  const b=await launch();
  try{
    const data={};
    for(const route of ["home","library","quiz"]){
      const p=await client(b,{open:route!=="quiz"});
      await p.addInitScript(()=>{
        const log=window.__trace=[];let last="";
        new MutationObserver(()=>{
          const s=(document.querySelector("main")?.innerText||"").replace(/\s+/g," ").slice(0,72);
          if (s!==last){last=s;log.push([Math.round(performance.now()),s]);}
        }).observe(document,{childList:true,subtree:true,characterData:true});
      });
      await p.goto("http://127.0.0.1:"+port+url[route]);
      await p.waitForTimeout(1050);
      const traces=await p.evaluate(()=>[...window.__trace,...performance.getEntriesByType("resource").map(e=>[Math.round(e.startTime),new URL(e.name).pathname,Math.round(e.responseEnd)])].sort((a,b)=>a[0]-b[0]));
      data[route]=traces;
      console.log(route, JSON.stringify(traces.filter(([,s])=>!s.startsWith("/_")&&!s.startsWith("/icons"))));
      await p.done();
    }
    log("zeitspur-"+port,data);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
