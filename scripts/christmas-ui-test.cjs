// Exercise the actual dashboard component, event handlers and effects without
// a browser or network. The scheduler models commit, paint and visibility.
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
const {jsx}=require("react/jsx-runtime");
const source=file=>ts.transpileModule(fs.readFileSync(file,"utf8"),{
  fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}
}).outputText;
const code=source("components/ChristmasDeal.tsx");
const dialogCode=source("components/ui/AtlasDialog.tsx");
const offerCode=source("lib/christmasOffer.ts");
const offer={};
new Function("exports","require",offerCode)(offer,name=>name==="./legal"?{TERMS_VERSION:"test"}:{
  PLUS_START:Date.parse("2027-01-31T23:00:00Z"),academicSemester:()=>({id:"FS2027"})});
const user={id:"demo",role:"student",study_year:2,close_circle:false,atlas_plus_free:false};
const normal={authenticated:true,hydrated:true,settings:{studyYear:"year2"},profile:user};
const calls=[];
let day=24,days=new Set(),lease,paid=false;
const date=()=>Date.parse("2026-12-"+day+"T12:00:00+01:00");
const network=async (id,data)=>{
  calls.push(data?.action || "get");
  if(!data) return {available:!paid,now:date(),automatic:days.size<3 && !days.has(day)};
  if(data.action==="claim") return {lease:lease||days.has(day)||days.size>=3?null:lease="unique"};
  if(data.action==="seen"){assert.equal(lease,data.lease);days.add(day);lease=null;return {ok:true};}
  if(data.action==="yield")lease=null;
};
function mount({mobile=false,study=normal,plan="off",path="/",ready=true,welcome=false,blocked=false,hidden=false}={}){
  const hooks=[],listeners={},timers=new Map(),frames=new Map();
  let ix=0,count=0,dirty=false,mounting=true,tree,props,invalidated;
  const hooksApi={
    useState(init){
      const i=ix++;
      if(!hooks[i])hooks[i]={v:init};
      return [hooks[i].v,v=>{if(!Object.is(hooks[i].v,v)){hooks[i].v=v;dirty=true;}}];
    },
    useRef(value){const i=ix++;return hooks[i]??={current:value};},
    useContext:()=>({plan:{mode:plan}}),
    useEffect(fn,deps){
      const i=ix++,prior=hooks[i];
      if(!prior || prior.deps.some((x,j)=>!Object.is(x,deps[j])))hooks[i]={deps,fn,cleanup:prior?.cleanup};
    }
  };
  const win={addEventListener:(k,f)=>(listeners[k]??=new Set()).add(f),removeEventListener:(k,f)=>listeners[k]?.delete(f),
    setTimeout:(fn,ms)=>{timers.set(++count,{fn,ms});return count;},clearTimeout:i=>timers.delete(i),
    setInterval:()=>-1,clearInterval:()=>{}};
  const doc={...win,hidden,readyState:"complete",querySelector:()=>blocked,elementFromPoint:()=>true};
  const modules={
    react:hooksApi,"next/navigation":{usePathname:()=>path},"@/lib/christmasOffer":offer,
    "@/lib/christmasClient":{dealRequest:network,watchPurchase:(_,live,cb)=>{invalidated=cb;},notifyPurchase(){},channelName:()=>"demo"},
    "@/lib/supabaseClient":{getStoredSession:()=>({user}),AUTH_SESSION_CHANGED_EVENT:"auth"},
    "./study/ChristmasGreeting":{greetingVisit:new Map(welcome?[[user.id,date()]]:[])},
    "./study/UserStudyProvider":{useUserStudyContext:()=>study},"./ChristmasDeal.module.css":{default:{}},
    "./ui/AtlasDialog":{AtlasDialog:"dialog"},"./ui/Pending":{ActionLabel:"span"},"./AtlasPlusMark":{AtlasPlusMark:"mark"},
    "./BrandContext":{},"@/lib/legal":{},"lucide-react":{Gift:"gift",X:"x",Snowflake:"snow"}
  };
  const out={};
  new Function("exports","require","window","document","Date","requestAnimationFrame","cancelAnimationFrame","BroadcastChannel",code)(
    out,k=>modules[k]||require(k),win,doc,{now:date},f=>{frames.set(++count,f);return count;},n=>frames.delete(n),undefined);
  const root=out.ChristmasDeal({mobile,ready});
  if(!root)return null;
  const api={
    doc,frames,
    async render(){
      for(let pass=0;pass<10;pass++){
        if(dirty||mounting){
          mounting=false;dirty=false;ix=0;
          tree=root.type(root.props);
          props=tree?.props.children[1]?.props;
          if(tree) tree.props.children[0].props.ref.current={getClientRects:()=>[{}]};
          if(props) {
            const content=props.children(()=>{});
            content.props.heading.current={closest:()=>({open:true,contains:()=>true}),
              getClientRects:()=>[{}],getBoundingClientRect:()=>({x:0,y:0,width:200,height:50})};
          }
          for(const h of hooks)if(h.fn){h.cleanup?.();h.cleanup=h.fn();delete h.fn;}
        }
        await Promise.resolve();
      }
      assert(!dirty);
    },
    async timer(){for(const [i,t] of [...timers])if(t.ms<2000){timers.delete(i);await t.fn();}await api.render();},
    async paint(){for(let k=0;k<2;k++)for(const [i,fn] of [...frames]){frames.delete(i);fn();}await api.render();},
    get chip(){return tree?.props.children[0]?.props;},
    get open(){return !!props;},
    async manual(){api.chip.onClick();await api.render();},
    async close(escape=false){
      const content=props.children(props.onDismiss);
      if(escape) {
        const dialog={};
        const react={...hooksApi,useEffect:()=>{},useLayoutEffect:()=>{},useCallback:f=>f,useRef:v=>({current:v})};
        new Function("exports","require","document",dialogCode)(dialog,k=>k==="react"?react:k==="react-dom"?
          {createPortal:v=>v}:k.includes("AtlasIcon")?{AtlasIcon:"icon"}:require(k),doc);
        const el=dialog.AtlasDialog({...props,children:jsx("span",{})});
        el.props.onCancel({preventDefault(){}});
      }else{
        const i=ix;
        const body=content.type(content.props);ix=i;hooks.length=i;
        const note=body.props.children[1].props.children[3];
        assert.match([note.props.children].flat().join(""),/Insgesamt 50 Plätze/);
        const x=body.props.children[0];
        assert.equal(x.props["aria-label"],"Schliessen");
        x.props.onClick();
      }
      await api.render();assert(!api.open);
    },
    async purchase(){invalidated();await api.render();assert(!api.chip && !api.open);},
    destroy(){for(const h of hooks)h.cleanup?.();}
  };
  return api;
}
async function main(){
  for(const args of [{path:"/quiz/1"},{path:"/train"},{ready:false},{plan:"loading"},{plan:"error"},
    ...[{authenticated:false},{hydrated:false},{onboardingOpen:true},{releaseUser:"demo"},{semesterPromptOpen:true},
       {profile:null},{profile:{...user,close_circle:true}},{profile:{...user,study_year:4},settings:{studyYear:"year4"}},
       {profile:{...user,study_year:null}}].map(changes=>({study:{...normal,...changes}}))])assert.equal(mount(args),null);
  for(const opts of [{hidden:true},{blocked:true},{welcome:true}]) {
    const v=mount(opts);await v.render();await v.timer();assert(!v.open);v.destroy();
  }
  assert.equal(calls.includes("claim"),false);
  console.log("✓ Keine Anzeige während Laden, Onboarding, Training, Prüfung, Begrüssung, fremdem Dialog oder im Hintergrund");
  const invisible=mount();await invisible.render();await invisible.timer();invisible.doc.hidden=true;await invisible.paint();
  assert.equal(days.size,0);assert(!invisible.open);invisible.destroy();
  for(day of [24,26,29]){
    const a=mount(),b=mount({mobile:true});
    await Promise.all([a.render(),b.render()]);
    await Promise.all([a.timer(),b.timer()]);
    assert.equal(+a.open + +b.open,1);
    const shown=a.open?a:b;assert.equal(calls.filter(c=>c==="seen").length,days.size);
    await shown.paint();assert(days.has(day));await shown.close();
    await shown.manual();await shown.close(true);a.destroy();b.destroy();
    const reload=mount();await reload.render();await reload.timer();assert(reload.chip && !reload.open);reload.destroy();
  }
  assert.equal(calls.filter(c=>c==="seen").length,3);
  console.log("✓ Sichtbarkeit, parallele Desktop-/Mobilinstanzen, drei X, Escape, erneuter Login und manuelles Öffnen");
  day=31;const fourth=mount({mobile:true});await fourth.render();await fourth.timer();
  assert(!fourth.open);assert.match(fourth.chip["aria-label"],/12 Std. 0 Min./);
  await fourth.manual();assert(fourth.open);await fourth.paint();assert.equal(calls.filter(c=>c==="seen").length,3);
  paid=true;await fourth.purchase();fourth.destroy();
  const buyer=mount();await buyer.render();assert(!buyer.chip && !buyer.open);buyer.destroy();
  console.log("✓ Vierter Besuch, letzte Stunden, manuelles Öffnen ohne Verbrauch, Kauf in anderer Instanz");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
