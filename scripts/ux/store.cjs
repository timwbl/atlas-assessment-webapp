// Isolated tab, browser storage and the real progressStore without React.
const ts=require("typescript");
const {path,fs,launch,client,log,target,after}=require("./lab.cjs");
const folder=after?process.cwd():path.resolve(process.env.UX_BASE||"../tmp/atlas-ux-lab/base");
const modules={};
function add(id){
  if(id in modules)return;
  const js=ts.transpileModule(fs.readFileSync(path.join(folder,id+".ts"),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  modules[id]="function(exports,require){\n"+js+"\n}";
  for(const m of js.matchAll(/require\("([^"]+)"\)/g)){
    if(!m[1].startsWith("."))throw Error(m[1]);
    add(path.join(path.dirname(id),m[1]));
  }
}
add("lib/progressStore");
function bootstrap(sources){
  const cache={};
  function load(id){
    if(cache[id])return cache[id];
    const obj=cache[id]={};
    sources[id](obj, name=>load(new URL(name,"http://127.0.0.1/"+id).pathname.slice(1)));
    return obj;
  }
  window.store=load("lib/progressStore");
}
const bundle="("+bootstrap+")({"+Object.entries(modules).map(([id,s])=>JSON.stringify(id)+":"+s).join(",")+"});";
(async()=>{
  const b=await launch(),data={};
  try{
    for(const size of [0,12,200]){
      const p=await client(b,{size});
      await p.route("**/local-lab",r=>r.fulfill({body:"<!doctype html>",contentType:"text/html"}));
      await p.goto("/local-lab");
      await p.addScriptTag({content:bundle});
      if(p.errors.length)throw Error(p.errors.join(","));
      data[size]=await p.evaluate(({id,q})=>{
        const s=window.store;
        const all=s.getAllProgress(),text=JSON.stringify(all);
        function cost(fn,r=1){
          const series=[];
          for(let i=0;i<32;i++){
            const t=performance.now();
            for(let j=0;j<r;j++)fn(j);
            if(i>=2)series.push((performance.now()-t)/r);
          }
          return series;
        }
        const key=Object.keys(localStorage).find(k=>k.startsWith("atlas-assessment-progress-v1:ekp:")&&!k.endsWith(":synced"));
        // Alternate equal-size serialisations so Chromium cannot skip identical writes.
        let n=0;
        const read=cost(s.getProgressSnapshot||s.getAllProgress,s.getProgressSnapshot?100:1);
        const copy=cost(s.getAllProgress), stringify=cost(()=>JSON.stringify(all));
        const storage=cost(()=>localStorage.setItem(key,(++n%2?" ":"\n")+text));
        const dispatch=cost(()=>window.dispatchEvent(new CustomEvent(s.PROGRESS_CHANGED_EVENT)),100);
        const saves=cost(()=>s.toggleQuestionReview(id,q));
        return {chars:text.length,copy,read,stringify,storage,dispatch,saves};
      },{id:target.id,q:target.questions[0].id});
      console.log(size,Object.entries(data[size]).map(([k,v])=>k+" "+(typeof v==="number"?v:v.slice().sort((a,b)=>a-b)[22].toFixed(3))).join(", "));
      await p.done();
    }
    log("speicher",data);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
