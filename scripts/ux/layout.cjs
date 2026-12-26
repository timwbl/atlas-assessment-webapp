const {client,launch,log,url,selectors}=require("./lab.cjs");
const traces=[];
(async()=>{
 const b=await launch(false);
 try{
 for(const route of ["home","library","quiz","detail"]){
  const p=await client(b,{open:route==="home"});
  const cdp=await p.context().newCDPSession(p);
  await cdp.send("Network.enable");
  await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
  await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:120,downloadThroughput:1600000/8,uploadThroughput:750000/8,connectionType:"cellular3g"});
  await p.addInitScript(()=>{
    const traces=window.__traces=[];
    let prev="";
    const frame=()=>{
     const entries=[...document.querySelectorAll('main,main>header,main>div:first-of-type,section[aria-label="Lernstand"],[class*="LearningActions_next"],.atlas-footer,main [data-next],.atlas-quiz-session')].map(el=>{
       const rect=el.getBoundingClientRect();return [el.className?.toString().slice(0,26),Math.round(rect.y),Math.round(rect.height),Math.round(rect.width),el.getAttribute("data-more")||"",getComputedStyle(el).minHeight,el.parentElement.tagName];
     });
     if(JSON.stringify(entries)!==prev){prev=JSON.stringify(entries);traces.push({time:Math.round(performance.now()),entries})}
     requestAnimationFrame(frame);
    };requestAnimationFrame(frame);
  });
  await p.goto(url[route],{waitUntil:"domcontentloaded"});
  await p.locator(selectors[route]).first().waitFor();
  await p.waitForTimeout(850);
  const entries=await p.evaluate(()=>window.__traces);
  traces.push({route,entries});log("geometrie",traces);console.log(route,entries.length);
  await p.done();
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
