const {launch,client,visit,log,after,search,result,target,base,url}=require("./lab.cjs");
const all={};
const write=()=>log("aktionen",all);
async function series(p,kind,n=30){
  const data=await p.evaluate(async({kind,n,search,result})=>{
    const $=s=>document.querySelector(s);
    const frame=()=>new Promise(r=>requestAnimationFrame(r));
    const series=[];
    for(let i=0;i<n;i++){
      let el,check,action;
      if(kind==="search"){
        const input=$(search);
        const value=i%2?"Herzmetabolismus":"Membrantransport II";
        const query=()=>[...document.querySelectorAll('main a[href*="/assessment/"]')].find(e=>e.innerText.toLowerCase().includes(value.toLowerCase())&&e.getClientRects().length);
        el=input;check=()=>!!query()&&!(i%2?false:document.querySelector(result));
        action=()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,value);el.dispatchEvent(new InputEvent("input",{inputType:"insertText",bubbles:true,data:value}))};
      }else if(kind==="next"){
        const title=$(".quiz-question-title").innerText;
        el=$(".quiz-action-buttons .btn-primary");
        check=()=>$(".quiz-question-title")?.innerText!==title&&!!$(".question-option:not(:disabled),.kprim-toggle-group button:not(:disabled)");
      }else if(kind==="menu"){
        el=$("details.quiz-session-options summary");check=()=>el.parentElement.open;
      }else{
        const s=kind==="mark"?".atlas-quiz-review-button":".question-option";
        el=$(s);
        const expected=kind==="mark"?el.getAttribute("aria-pressed")!=="true":kind==="select";
        if(el.getAttribute("aria-pressed")===String(expected)){el.click();await frame();await frame()}
        check=()=>$(s).getAttribute("aria-pressed")===String(expected);
      }
      if(!el||el.disabled)throw Error("not interactive: "+kind);
      if(kind!=="search")el.scrollIntoView({block:"center",behavior:"instant"});
      await frame();
      const start=performance.now();
      if(action)action();else el.click();
      let tries=0;
      do{await frame();if(++tries>160)throw Error("DOM state missing "+kind+" #"+i)}while(!check());
      let hit=true;
      if(kind==="search"){
        const link=$('main a[href*="/assessment/"]');
        const rect=link.getBoundingClientRect();
        hit=rect.top>=0&&rect.top<innerHeight&&link.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+20));
      }
      series.push({ms:performance.now()-start,hit});
      if(kind==="menu"){el.click();await frame()}
      if(kind==="next")await new Promise(r=>setTimeout(r,335));
    }
    return series;
  },{kind,n,search,result});
  console.log(kind,data.length,data.filter(d=>d.hit).length,Math.round(data.map(d=>d.ms).sort((a,b)=>a-b)[Math.ceil(.75*n)-1]));
  return data;
}
async function nav(p){
  const hops=[];
  for(let i=0;i<30;i++){
    const to=i%2===0?"library":"home";
    const query=to==="library"?'nav a[href^="/assessments"]':'nav a[href="/"]';
    const dest=to==="library"?search:'main a[href*="resume=1"]';
    const link=p.locator(query).filter({visible:true}).first();await link.waitFor();
    const data=await p.evaluate(async({query,dest})=>{
      const el=[...document.querySelectorAll(query)].find(e=>e.getClientRects().length);
      const start=performance.now();el.click();
      let blank=0;
      while(performance.now()-start<4000){
        await new Promise(r=>requestAnimationFrame(r));
        const d=document.querySelector(dest),rect=d?.getBoundingClientRect();
        if(!document.querySelector("main")||document.querySelector('main.atlas-page-loading,main[aria-busy=true][data-area]'))blank++;
        if(location.pathname===(query.includes("assessments")?"/assessments":"/") && d && rect?.width&& d.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)))return {ms:performance.now()-start,blank,hit:true};
      }
      throw Error("navigation: "+location.pathname+" "+document.body.innerText.slice(0,300));
    },{query,dest});
    hops.push({...data,to});await p.waitForTimeout(160);
  }
  return hops;
}
async function main(){
  const b=await launch();
  try{
    for(const size of [0,12,200]){
      const p=await client(b,{open:false,size});
      await p.addInitScript(()=>{
        const storage=Storage.prototype.setItem,str=JSON.stringify;
        const result=window.__saves={writes:[],serialization:[],changes:0};
        Storage.prototype.setItem=function(k,v){
          const start=performance.now();storage.call(this,k,v);
          if(k.includes("progress-v1"))result.writes.push([performance.now()-start,v.length]);
        };
        JSON.stringify=function(...args){const t=performance.now(),v=str.apply(JSON,args);if(v?.length>8000)result.serialization.push([performance.now()-t,v.length]);return v};
        addEventListener("atlas-progress-changed",()=>result.changes++);
      });
      await visit(p,"quiz");
      let requests=[];
      p.on("request",r=>{if(r.url().includes("user_progress"))requests.push([Date.now(),r.method()])});
      const data=all[size]={};
      for(const kind of ["select","deselect","mark","menu"]){data[kind]=await series(p,kind);write()}
      await p.waitForTimeout(3500);
      data.storage=await p.evaluate(()=>window.__saves);
      data.requests=requests;data.errors=p.errors;write();await p.done();
    }
    const l=await client(b);
    await visit(l,"library");await l.locator(search).focus();
    all.search=await series(l,"search");write();await l.done();
    const p=await client(b);
    await visit(p,"home");all.nav=await nav(p);write();await p.done();
    all.next=[];
    for(let i=0;i<2;i++){
      const q=await client(b,{open:false});await visit(q,"/quiz/"+target.id+"?mode=exam",".quiz-question-title");
      all.next.push(...await series(q,"next",15));write();await q.done();
    }
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
