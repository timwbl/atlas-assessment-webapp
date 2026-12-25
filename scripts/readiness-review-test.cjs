const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}
}).outputText,file);
function storage(){
  const map=new Map();
  return {getItem:k=>map.get(k) ?? null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
global.window=Object.assign(new EventTarget(),{localStorage:storage(),sessionStorage:storage()});
const {recordAttempt,resetProgress,getAllProgress}=require("../lib/progressStore");
const {saveSession,setSessionPersistence}=require("../lib/supabaseClient");
const {lastReadiness,saveReadiness}=require("../lib/readinessPreview");
const {roundExam,readinessCatalogs}=require("../lib/readinessCatalog");
const {compareRound}=require("../lib/readinessImpact");
const {examInsights}=require("../lib/examInsights");
const {practiceBlock}=require("../lib/practicePool");
// Keep the real versioning path while isolating the unit suite from Netlify.
const editorialStorage=require("../lib/editorial/storage");
editorialStorage.readManifest=async()=>({data:editorialStorage.empty(),etag:""});
const {loadAssessmentFiles}=require("../lib/serverAssessments");

const a={id:"lecture",block:"Block 1",lectureCode:"KV1",title:"Lecture",questionIds:["p1","p2"]};
const b={id:"altfragen_block_1_hs_v1",block:"Altfragen",lectureCode:"ALT-BLOCK-1",title:"Altfragen Block 1",questionIds:["a1","a2"]};
const c={...b,id:"altfragen_j2_mc1_block_1",questionIds:["a1","a2"]};
const self={...a,id:"altfragen_j4_ekp_selbsttest",block:"EKP"};
const past={...b,id:"altfragen_j4_ekp_altpruefungen"};
const catalogs=[a,b,c,self,past];
const expectedScope=(item,key)=>{
  const scope=roundExam(item);
  assert(scope,item.id);
  assert.equal(scope.term.id+":"+scope.exam,key);
};
const key="year1-hs:eMC1";
const login=id=>saveSession({user:{id},access_token:"token-"+id});
let id=0;
function complete(item,source,day,correct=true,open=false){
  const mixed=source!==item;
  const questions=source.questionIds.map(q=>({id:mixed ? "mix-"+q : q, type:"A",tags:[],
    ...(mixed && {sourceAssessmentId:source.id,sourceQuestionId:q})}));
  const assessment={...item,questions};
  const scope=roundExam(assessment);
  const rows=questions.map(question=>({question,answer:open?{}:{selected:"A"},correct}));
  const at=new Date(Date.UTC(2026,11,day)).toISOString();
  const attempt={id:"r"+(++id),score:correct?100:0,completedAt:at,
    questionResults:rows.map(r=>({questionId:r.question.id,answer:r.answer,status:correct?"correct":"incorrect",points:+correct}))};
  let pair;
  recordAttempt(assessment,attempt,rows,false,(before,after)=>{pair=[before,after]});
  assert(pair);
  const result=compareRound(scope,catalogs,assessment,...pair,at);
  assert(result);
  assert.equal(result.impact.after,examInsights(catalogs,getAllProgress(),scope.term.year,scope.exam).index);
  if(mixed)assert.equal(compareRound(scope,[],assessment,...pair,at),null);
  return result;
}
async function main(){
  login("alice");
  expectedScope(a,key);
  expectedScope(b,key);
  expectedScope(c,"year2-hs:eMC1");
  expectedScope({...c,id:"altfragen_j2_mc1_querschnitt"},"year2-hs:eMC1");
  expectedScope({...a,id:"block-readiness:j2-block2"},"year2-hs:eMC1");
  expectedScope({...a,id:"exam-readiness:year1:eMC3"},"year1-fs:eMC3");
  expectedScope(self,"year4:EKP");
  expectedScope(past,"year4:EKP");
  assert.equal(roundExam({...a,block:"3D-MC"}),null);
  const items=(await loadAssessmentFiles()).flatMap(f=>f.assessment ? [f.assessment] : []).filter(practiceBlock);
  assert(items.length>0);
  for (const item of items) assert(roundExam(item),item.id);
  assert.deepEqual(readinessCatalogs([a,b],{extra:[],access:false}),[a]);
  const one=complete(a,a,1);
  assert.deepEqual([one.impact.before,one.impact.after,one.impact.firstSeen],[1,50,2]);
  const two=complete({...b,id:"altfragen_mix_year1_eMC1"},b,1);
  assert.deepEqual([two.impact.before,two.impact.after,two.impact.firstSeen],[50,100,2]);
  const three=complete({...a,id:"block-readiness:block1"},a,2);
  assert.deepEqual([three.impact.before,three.impact.after,three.impact.firstSeen],[100,100,0]);
  const four=complete(b,b,2);
  assert.deepEqual([four.impact.before,four.impact.after],[100,100]);
  const same=complete(a,a,2,true,true);
  assert.deepEqual([same.impact.before,same.impact.after],[100,100]);
  const loss=complete(b,b,2,false);
  assert.equal(loss.impact.before,100);
  assert.equal(loss.impact.after,88);
  assert.equal(complete(c,c,2).impact.before,1);
  assert.equal(complete(self,self,2).impact.after,50);
  assert.equal(complete(past,past,2).impact.after,100);
  saveReadiness("alice",key,loss.current);
  assert.equal(lastReadiness("alice",key).index,loss.impact.after);
  assert.deepEqual(lastReadiness("alice",key).points,loss.current.points);
  assert.equal(lastReadiness("alice","year2-hs:eMC1"),null);
  const cacheKey="atlas:readiness:v5:alice";
  assert(!/questionIds|recentResponses|lecture|attempt|groups|answers|today/.test(window.localStorage.getItem(cacheKey)));
  login("bob");
  assert.equal(lastReadiness("alice",key),null);
  assert.equal(lastReadiness("bob",key),null);
  saveReadiness("alice",key,one.current);
  login("alice");
  assert.equal(lastReadiness("alice",key).index,loss.impact.after);
  resetProgress(a.id);
  assert.equal(lastReadiness("alice",key),null);
  const previousWeights={...one.current,points:{coverage:25,latest:17.5,first:7.5}};
  window.localStorage.setItem("atlas:readiness:v4:alice",JSON.stringify({[key]:previousWeights}));
  assert.equal(lastReadiness("alice",key),null);
  window.localStorage.setItem(cacheKey,"invalid");
  assert.equal(lastReadiness("alice",key),null);
  setSessionPersistence(false);
  saveReadiness("alice",key,four.current);
  assert.equal(lastReadiness("alice",key).index,100);
  assert.equal(window.localStorage.getItem(cacheKey),"invalid");
  window.sessionStorage.setItem=()=>{throw Error("full")};
  saveReadiness("alice",key,one.current);
  assert.equal(lastReadiness("alice",key).index,100);
  if (process.argv[2]) {
    const payload=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
    for(const item of payload.firstYear) assert(roundExam(item),item.id);
  }
  console.log("Readiness review passed:",items.length,"exercise series, mixed practice and past exams, EKP, gains, losses, missing data, reset, cache and account isolation.");
}
main().catch(error=>{console.error(error);process.exitCode=1});
