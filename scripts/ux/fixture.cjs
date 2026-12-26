// Loopback-only, in-memory stand-in for Auth/PostgREST. No credentials, orders or external I/O.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const {randomUUID} = require("node:crypto");
const target = require("../../public/assessments/J2_Block1_KV16_ATLAS_Assessment.json");
const dir = path.resolve(__dirname, "../../public/assessments");
const pool = fs.readdirSync(dir).filter(f=>f.endsWith(".json")).map(f=>require(path.join(dir,f)))
  .filter(a=>a.id && a.id!==target.id && a.active!==false && a.questions?.length && !a.id.startsWith("altfragen_"))
  .sort((a,b)=>Number(/^J2 Block [123]/.test(b.block))-Number(/^J2 Block [123]/.test(a.block)));
const stamp = n=>new Date(Date.parse("2026-12-24T15:15:00Z")-n*3600000).toISOString();
function row(a,i) {
  const completedAt=stamp(20+i), questionStats={}, answers={}, questionResults=[], wrongQuestionIds=[];
  for(const [j,q] of a.questions.entries()){
    const ok=(j+i)%5!==0, marked=(j+i)%11===0;
    const answer=q.type==="KPRIM"?{kprim:Object.fromEntries(q.options.map((o,k)=>[o.id,ok||k>1?o.correct:!o.correct]))}
      :{selected:q.options.find(o=>o.correct===ok)?.id};
    answers[q.id]=answer;
    if(!ok)wrongQuestionIds.push(q.id);
    questionResults.push({questionId:q.id,answer,optionOrder:q.options.map(o=>o.id),status:ok?"correct":"incorrect",points:+ok,maxPoints:1});
    questionStats[q.id]={seen:1,correct:+ok,wrong:+!ok,lastCorrect:ok,firstCorrect:ok,markedForReview:marked,priority:"normal",
      confidence:j%7===0?"unsure":"sure",lastAnsweredAt:completedAt};
  }
  const total=questionResults.length,correct=total-wrongQuestionIds.length,score=Math.round(100*correct/total);
  return {assessmentId:a.id,questionStats,bestScore:score,lastScore:score,lastAttemptAt:completedAt,errorTags:{},
    attempts:[{id:"test-"+i,assessmentId:a.id,mode:"training",score,correct,points:correct,maxPoints:total,total,
      startedAt:stamp(21+i),completedAt,answers,wrongQuestionIds,questionResults}]};
}
function session(a,index=7,n=20,hours=0){
  const questions=a.questions.slice(0,n);
  return {roundId:"0db40e4c-b317-4613-a5d6-70806151010"+hours,assessmentId:a.id,blockId:a.block,lectureId:a.lectureCode,
    currentQuestionIndex:index,questionOrder:questions.map(q=>q.id),optionOrder:Object.fromEntries(questions.map(q=>[q.id,q.options.map(o=>o.id)])),
    answers:Object.fromEntries(questions.slice(0,index).map(q=>[q.id,row(a,1).attempts[0].answers[q.id]])),
    revealedQuestionIds:questions.slice(0,index).map(q=>q.id),startedAt:stamp(hours+1),lastOpenedAt:stamp(hours),mode:"training",
    ...(n<20?{quickType:"random",randomLimit:n}:{})};
}
function make({id=randomUUID(),role="standard",size=12,open=true,block=false,intro=false,year="year2",semester="hs"}={}){
  const user={id,email:"lea@example.invalid",email_confirmed_at:stamp(200),user_metadata:{name:"Lea Keller",
    ...(role==="new"?{}:{atlas_study_settings:{studyYear:year,semester,examPreparation:{mode:"semester",selectedExams:[]},ariEnabled:false}}),
    atlas_semester_announcement_fs2027_seen:true}};
  const profile={id,display_name:"Lea Keller",role:role==="admin"?"admin":"student",email:user.email,study_year:Number(year.at(-1)),created_at:stamp(200),
    close_circle:false,atlas_plus_free:false,atlas_supporter:false};
  const local={};
  if(role!=="guest"){
    local["atlas-supabase-session-v1"]=JSON.stringify({access_token:"ux-"+id,user});
    local["atlas-user-display-name"]="Lea Keller";
  }
  const history=Object.fromEntries([target,...pool].slice(0,size).map((a,i)=>[a.id,row(a,i)]));
  if(open && history[target.id]){
    history[target.id].activeSession=session(target,open==="short"?3:7,open==="short"?5:20);
    if(history[pool[0].id])history[pool[0].id].activeSession=session(pool[0],1,5,2);
  }
  const key="atlas-assessment-progress-v1:ekp:"+id;
  const rows=Object.entries(history).map(([assessment_id,progress])=>({assessment_id,progress,updated_at:stamp(0),user_id:id}));
  local[key]=JSON.stringify(history);
  local[key+":synced"]=JSON.stringify(rows.map(r=>[r.assessment_id,r.updated_at]));
  if(block)local["atlas-assessment-library-selection-v1"]=JSON.stringify({semester:"HS2026",blockId:"HS2026-block-1",updatedAt:stamp(0)});
  return {user,profile,rows,role,seed:{local,session:intro?{}:{"atlas:tab-intro":"1"},id}};
}
function install(seed){
  if(location.hostname!=="127.0.0.1" || sessionStorage.getItem("ux-run")===seed.id)return;
  for(const [k,v] of Object.entries(seed.local))localStorage.setItem(k,v);
  for(const [k,v] of Object.entries(seed.session))sessionStorage.setItem(k,v);
  sessionStorage.setItem("ux-run",seed.id);
}
const host="127.0.0.1";
const origins=[49380,49381,49382,49383,49384,49385,49386].map(port=>"http://"+host+":"+port);
const accounts=new Map();
function register(options){
  const data=make(options);
  const {id}=data.user;
  accounts.set(id,{...data,store:new Map(data.rows.map(row=>[row.assessment_id,row])),writes:0});
  // Keep manual preview accounts while automated tests rotate through profiles.
  const preview=options.preview===true;
  accounts.get(id).preview=preview;
  const peers=[...accounts].filter(([,row])=>row.preview===preview);
  if(peers.length>(preview?16:48))accounts.delete(peers[0][0]);
  return data.seed;
}
async function serve(req,res){
  const origin=req.headers.origin;
  if((origin && !origins.includes(origin))||!origins.includes("http://"+req.headers.host)){res.writeHead(403).end();return;}
  const reply=(data,status=200,mime="application/json")=>{
    res.writeHead(status,{"Content-Type":mime+"; charset=utf-8","Cache-Control":"no-store","Access-Control-Allow-Origin":origin||origins[0],
      "Timing-Allow-Origin":origin||origins[0],"Access-Control-Allow-Methods":"GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":"authorization, apikey, content-type, prefer, range, accept, x-client-info"});
    res.end(mime==="application/json"?JSON.stringify(data):data);
  };
  if(req.method==="OPTIONS")return reply({});
  const url=new URL(req.url,origins[1]),p=url.pathname,q=url.searchParams;
  let raw="";
  for await(const b of req){raw+=b;if(raw.length>6000000)return reply({},413)}
  const data=raw?JSON.parse(raw):{};
  const id=(req.headers.authorization||"").replace(/^Bearer ux-/,"");
  if(p==="/seed" && req.method==="POST")return reply(register(data));
  if(p==="/state" && accounts.has(id))return reply({rows:[...accounts.get(id).store.values()],writes:accounts.get(id).writes});
  if(p==="/rest/v1/app_settings")return reply([{value:{enabled:false}}]);
  if(p==="/auth/v1/token" || p==="/auth/v1/signup"){
    const seed=register({role:p.endsWith("signup")?"new":"standard",size:0,open:false});
    return reply(JSON.parse(seed.local["atlas-supabase-session-v1"]));
  }
  if(p==="/rest/v1/summary_downloads" && req.method==="GET")return reply([]);
  const a=accounts.get(id);
  if(!a)return reply({message:"Testkonto fehlt"},401);
  if(p==="/auth/v1/user"){
    if(data.data)Object.assign(a.user.user_metadata,data.data);
    return reply(a.user);
  }
  if(p==="/rest/v1/profiles")return reply([a.profile]);
  if(p==="/rest/v1/rpc/atlas_activity_config")return reply(null);
  if(p==="/rest/v1/altfragen_access_requests")return reply(["approved","denied","pending"].includes(a.role)?[{
    id,user_id:id,user_email:a.user.email,display_name:a.profile.display_name,study_year:2,status:a.role,created_at:stamp(1),updated_at:stamp(0)}]:[]);
  if(p==="/rest/v1/user_progress"){
    const filter=q.get("assessment_id")||"";
    const keys=filter.startsWith("in.(")?JSON.parse("["+filter.slice(4,-1)+"]"):filter?[filter.slice(3)]:null;
    let rows=[...a.store.values()].filter(r=>!keys||keys.includes(r.assessment_id));
    if(req.method==="POST"){
      rows=data.filter(r=>r.user_id===id&&!a.store.has(r.assessment_id));
      for(const r of rows)a.store.set(r.assessment_id,r);
      a.writes+=rows.length;
    }
    if(req.method==="PATCH"){
      rows=rows.filter(r=>"eq."+r.updated_at===q.get("updated_at"));
      for(const r of rows)Object.assign(r,data);
      a.writes+=rows.length;
    }
    if(req.method==="DELETE"){a.store.clear();return reply([])}
    return reply(q.get("select")?.includes("progress")?rows:rows.map(({assessment_id,updated_at})=>({assessment_id,updated_at})));
  }
  return reply([]);
}
if(require.main===module){
  http.createServer((req,res)=>serve(req,res).catch(e=>{console.error(e.message);res.writeHead(500).end()}))
    .listen(49381,host,()=>console.log("Isolierte Testkonten · 127.0.0.1:49381"));
}
module.exports={target,pool,make,session,install,origins};
