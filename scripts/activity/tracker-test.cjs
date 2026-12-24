// Real client code with a deterministic clock and no network.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const {randomUUID}=require("node:crypto");
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}
}).outputText,file);

const storage=()=>{
  const entries=new Map();
  return {get length(){return entries.size}, key:i=>[...entries.keys()][i],getItem:k=>entries.get(k)??null,
    setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k),clear:()=>entries.clear()};
};
let at=Date.parse("2026-12-23T14:30Z");
Date.now=()=>at;
const timers=new Map();
let handle=0;
global.localStorage=storage();
global.sessionStorage=storage();
global.document={visibilityState:"visible"};
Object.defineProperty(global,"navigator",{value:{onLine:true},configurable:true});
global.window=Object.assign(new EventTarget(),{localStorage,sessionStorage,
  setTimeout:(f,ms)=>{timers.set(++handle,{at:at+ms,f});return handle;},clearTimeout:id=>timers.delete(id)});
const drain=()=>new Promise(resolve=>setImmediate(resolve));
async function advance(ms){
  const end=at+ms;
  while(true){
    const [next]=[...timers.entries()].sort((a,b)=>a[1].at-b[1].at);
    if(!next || next[1].at>end)break;
    at=next[1].at;timers.delete(next[0]);next[1].f();await drain();
  }
  at=end;await drain();
}
const user=randomUUID();
let identity=user,enabled=true,fail=false,epoch=randomUUID();
const receipts=[],attempts=[];
const api=require("../../lib/supabaseClient");
api.getStoredSession=()=>identity?{user:{id:identity},access_token:identity+"-token"}:null;
api.restRequest=async(path,init,token)=>{
  assert.equal(token,identity+"-token");
  assert.equal(init.cache,"no-store");
  if(path==="rpc/atlas_activity_config")return {enabled,epoch,heartbeat:30,idle:300};
  assert.equal(path,"rpc/atlas_activity_record");
  const batch=JSON.parse(init.body);
  assert.equal(batch.deployment_id,epoch);
  attempts.push(...batch.batch);
  if(fail)throw new Error("Offline");
  receipts.push(...batch.batch.map(signal=>({...signal,final:init.keepalive})));
  return enabled;
};
const {ActivityClient,activityArea,studyEvent,mountActivity,recordInteraction}=require("../../lib/activity/tracker");
const {roundMetadata,restoredKey}=require("../../lib/activity/round");
const sample={id:"kv16",lectureCode:"KV16",title:"Herzmetabolismus",questions:[{stem:"private",options:["private"]}],block:"j2-block1"};
const make=(item,mode="training",quick="")=>roundMetadata({...sample,...item},randomUUID(),mode,quick);
const round=make({});
const ctx=(action,r=round)=>({owner:user,round:r,action});
const client=async()=>{
  const tracker=new ActivityClient(identity);
  tracker.navigate("home");
  await tracker.configure();
  await drain();return tracker;
};
async function main(){
  assert.equal(activityArea("/admin/editor"),undefined);
  assert.equal(activityArea("/auth"),undefined);
  assert.equal(activityArea("/quiz/kv16"),"quiz");
  assert.deepEqual([round.kind,round.year,round.semester,round.exam,round.block],["questions",2,"hs","eMC1","j2-block1"]);
  assert.equal(make({id:"altfragen_j4_ekp_selbsttest",block:"Altfragen"}).kind,"self");
  assert.equal(make({id:"altfragen_j2_mc1_block_2",block:"Altfragen"},"exam").block,"j2-block2");
  assert.equal(make({id:"altfragen_mix_year2_eMC1",block:"Altfragen"}).quick,"random");
  assert.equal(make({id:"block-readiness:j2-block1"},"review","weak").kind,"practice");
  assert.equal(make({id:"atlas_day_123",title:"Kurzrunde 1"}).kind,"daily");
  assert.ok(!JSON.stringify(round).includes("private"));
  const then=new Date(at).toISOString();
  assert.equal(restoredKey("kv16",then,round.id),round.id);
  assert.equal(restoredKey("kv16",then),restoredKey("kv16",new Date(then).toUTCString()));
  let c=await client();
  await advance(65000);
  assert.equal(receipts.length,0,"login alone does not count");
  c.interact();await drain();
  assert.equal(receipts.at(-1).event,"open");
  await advance(29999);assert.equal(receipts.length,1);
  await advance(1);assert.equal(receipts.length,2);
  await advance(270000);assert.equal(receipts.length,10,"reading time capped at five minutes");
  await advance(900000);assert.equal(receipts.length,10);
  c.interact();await drain();assert.equal(receipts.length,11);
  document.visibilityState="hidden";c.hide();await drain();
  assert.ok(receipts.at(-1).hidden && receipts.at(-1).final);
  c.interact();await advance(120000);assert.equal(receipts.length,12);
  document.visibilityState="visible";c.reconnect();await advance(90000);
  assert.equal(receipts.length,12,"focus alone does not count");
  c.dispose();
  c=await client();
  c.navigate("quiz");
  c.learn(ctx("resume"));await advance(30001);assert.equal(receipts.length,12);
  c.interact();await drain();c.learn(ctx("resume"));await drain();
  assert.equal(receipts.length,13);assert.equal(receipts.at(-1).event,"resume");
  c.navigate("past");c.leaveRound(round.id);await drain();
  c.navigate("quiz");c.learn(ctx("resume"));await drain();
  assert.equal(receipts.at(-1).event,"resume");
  c.learn(ctx("finish"));await drain();assert.equal(receipts.at(-1).event,"finish");
  await advance(90000);assert.equal(receipts.at(-1).event,"finish");
  const other=make({},"review","random");
  c.learn(ctx("restart",other));await drain();
  assert.equal(receipts.at(-1).event,"restart");
  assert.ok(!JSON.stringify(receipts).includes(user),"payload contains no user ID");
  const n=receipts.length;
  identity=randomUUID();c.interact();await advance(40000);c.dispose();
  assert.equal(receipts.length,n,"account switch cannot transfer payloads");
  identity=user;
  c=await client();fail=true;c.learn(ctx("start"));await drain();
  const retry=attempts.at(-1);
  assert.ok(localStorage.length);assert.equal(receipts.length,n);
  navigator.onLine=false;c.dispose();
  c=await client();c.learn(ctx("finish"));await drain();c.dispose();
  assert.equal(localStorage.length,2,"lifecycle survives an offline reload");
  identity=randomUUID();navigator.onLine=true;fail=false;
  const stranger=await client();stranger.dispose();assert.equal(receipts.length,n);
  identity=user;c=await client();
  assert.equal(receipts[n].key,retry.key);
  assert.deepEqual(receipts.slice(n).map(s=>s.event),["start","finish"]);
  assert.equal(localStorage.length,0);
  navigator.onLine=false;c.learn(ctx("restart",other));c.dispose();
  epoch=randomUUID();navigator.onLine=true;c=await client();
  assert.equal(receipts.length,n+2,"don't replay into another deployment");c.dispose();
  const write=localStorage.setItem;localStorage.setItem=()=>{throw Error("quota")};
  c=await client();c.learn(ctx("start"));await drain();assert.equal(receipts.at(-1).event,"start");
  localStorage.setItem=write;c.dispose();await drain();
  const baseline=receipts.length;
  const unmount=mountActivity(user,"/quiz/kv16");
  recordInteraction({isTrusted:false,key:"private"});
  const cleanup=studyEvent(user,round,"start");cleanup();
  const cleanupAgain=studyEvent(user,round,"start");await drain();
  assert.equal(receipts.length,baseline+1,"Strict Mode effect replay");
  assert.equal(receipts.at(-1).event,"start");
  cleanupAgain();await drain();unmount();await drain();
  c=await client();navigator.onLine=false;c.learn(ctx("start"));assert.equal(localStorage.length,1);
  identity=null;c.dispose();assert.equal(localStorage.length,0,"clear the offline queue on sign-out");
  navigator.onLine=true;identity=user;
  enabled=false;c=await client();
  const end=receipts.length;c.interact();c.learn(ctx("start"));await advance(60000);c.dispose();
  assert.equal(receipts.length,end);
  assert.equal(timers.size,0);
  console.log("Tracker OK: auth, formats, reading, idle, visibility, resume, restart, offline reload, retries, quota, Strict Mode and off switch");
}
main().catch(e=>{console.error(e);process.exit(1)});
