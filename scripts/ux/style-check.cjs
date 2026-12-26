const {client,launch,url,origins,fs,path,out,log,getSeed,search,target}=require("./lab.cjs");
const sharp=require("sharp");
const assert=require("node:assert/strict");
const folder=path.join(out,"protokolle","css");fs.mkdirSync(folder,{recursive:true});
const summary=[];
const names=["home","library","library-filtered","detail","quiz","resume","train","progress","journal","downloads","anki","alt","settings","first","guest","admin","maintenance"];
async function capture(browser,id,origin,viewport,seed){
 const p=await client(browser,{...viewport,seed,motion:"reduce"});
 try{
 await p.addInitScript(()=>{let n=7;Math.random=()=>{n=n*48271%2147483647;return n/2147483647}});
 let route=url[id]||(["admin","first","guest"].includes(id)?"/":id==="maintenance"?"/maintenance":"/assessments");
 await p.goto(origin+route,{waitUntil:"domcontentloaded"});
 const selector=id==="guest"?".account-gate-form":id==="first"?"dialog[open]":id==="home"?"[data-next]":
   id==="quiz"||id==="resume"?".quiz-question-title":id==="detail"?"[data-lecture]":id.startsWith("library")?search:"main";
 await p.locator(selector).first().waitFor();
 if(id==="library-filtered"){await p.locator(search).fill("KV 16");await p.locator("[data-exercise]").first().waitFor()}
 await p.waitForTimeout(process.env.UX_STYLE?1600:710);
 await p.evaluate(async()=>{await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getComputedTiming().endTime<1000).map(a=>a.finished))});
 const rects=await p.evaluate(()=>[...document.querySelectorAll("h1,h2,main,main a,button,main p,summary,main input")].filter(e=>e.getClientRects().length).map(e=>{
  const r=e.getBoundingClientRect();
  return [e.tagName,Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];
 }));
 assert.deepEqual(p.errors,[]);
 const bar=await p.locator(".app-topbar").first().evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).backdropFilter]).catch(()=>null);
 return {rects,bar,image:await p.screenshot({fullPage:true,animations:"disabled",caret:"hide"})};
 }finally{await p.done()}
}
(async()=>{
 const b=await launch();
 try{
 for(const viewport of [{width:390,height:844},{width:1440,height:900,theme:"dark"},{width:760,height:900}]){
  for(const id of names){
   if(viewport.width===760&&!["home","library-filtered","detail","resume","train","progress","settings"].includes(id))continue;
   const key=id+"-"+viewport.width;
   if(process.env.UX_STYLE && !key.includes(process.env.UX_STYLE))continue;
   const seed=await getSeed({role:id==="first"?"new":["guest","admin"].includes(id)?id:"standard",open:id!=="quiz",size:id==="first"?0:12});
   const [a,c]=await Promise.all([6,5].map(n=>capture(b,id,origins[n],viewport,seed)));
   const raw=img=>sharp(img).removeAlpha().raw().toBuffer({resolveWithObject:true});
   const [x,y]=await Promise.all([raw(a.image),raw(c.image)]);
   const sameSize=x.info.height===y.info.height&&x.info.width===y.info.width;
   let changed=0;
   if(sameSize)for(let i=0;i<x.data.length;i+=3){
     if(Math.max(...[0,1,2].map(j=>Math.abs(x.data[i+j]-y.data[i+j])))>2)changed++;
   }
   const entry={key,bar:[a.bar,c.bar],elements:a.rects.length,geometry:JSON.stringify(a.rects)===JSON.stringify(c.rects),sameSize,pixels:sameSize?changed:null,area:x.info.height*x.info.width};
   console.log(key,entry.geometry,entry.pixels);
   if(!entry.geometry||changed||!sameSize){
    for(const [name,item] of [["vorher",a],["nachher",c]]){
     fs.writeFileSync(path.join(folder,key+"-"+name+".png"),item.image);
     fs.writeFileSync(path.join(folder,key+"-"+name+".json"),JSON.stringify(item.rects));
    }
   }
   summary.push(entry);log("css-vergleich"+(process.env.UX_STYLE?"-kontrolle":""),summary);
  }
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
