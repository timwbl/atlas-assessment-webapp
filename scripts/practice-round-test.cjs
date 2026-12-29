const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}
}).outputText,file);
const store=new Map();
global.window=Object.assign(new EventTarget(),{localStorage:{getItem:k=>store.get(k)||null,
  setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
window.sessionStorage=window.localStorage;
const {practiceScope,practiceBlock,practiceDepths,estimatedMinutes,practiceSelection,buildPracticeRound,
  blockPoolId,practiceExamId,matchesScope,exerciseExamPools,exerciseExamFilter}=require("../lib/practicePool");
const {roundCounts,chooseRound}=require("../lib/training");
const {blockColor}=require("../lib/blockColors");
const {formatBlockLabel}=require("../lib/blockLabels");
// Keep the real versioning path while isolating the unit suite from Netlify.
const editorialStorage=require("../lib/editorial/storage");
editorialStorage.readManifest=async()=>({data:editorialStorage.empty(),etag:""});
const {loadAssessmentFiles}=require("../lib/serverAssessments");
const {summarizeAssessment}=require("../lib/assessmentSummary");
const {validateAssessment}=require("../lib/assessmentValidator");
const {getAllProgress,recordAttempt,saveActiveQuizSession,clearActiveQuizSession}=require("../lib/progressStore");
const {catalogInsights,examInsights}=require("../lib/examInsights");

async function main(){
  const items=(await loadAssessmentFiles()).map(f=>f.assessment).filter(Boolean);
  const list=items.map(summarizeAssessment);
  const blocks=[...new Set(list.map(practiceBlock).filter(Boolean))];
  assert(blocks.length>1);
  const scopes=new Set();
  for (const block of blocks) {
    const id=blockPoolId(block);
    const scope=practiceScope(id);
    assert(scope,id);
    scopes.add(id);
    scopes.add(practiceExamId(scope.year,scope.exam));
  }
  assert.equal(practiceScope("exam-readiness:year4:EKP"),null);
  assert.equal(practiceScope("block-readiness:block45"),null);
  assert.deepEqual(practiceDepths.map(d=>[d.size,estimatedMinutes(d.size,d.size)]),[[15,8],[20,12],[35,25]]);
  assert.equal(estimatedMinutes(15,1),1);
  for (const id of scopes) {
    const scope=practiceScope(id);
    assert(scope,id);
    assert.deepEqual(practiceScope(encodeURIComponent(id)),scope);
    const available=list.filter(a=>matchesScope(a,scope));
    const count=available.reduce((n,a)=>n+a.questionIds.length,0);
    assert(count>0,id);
    for (const {size} of practiceDepths) {
      for (const kind of ["adaptive","random","unseen"]) {
        const selected=practiceSelection(scope,list,{},kind,size);
        assert.equal(selected.length,Math.min(size,count),id);
        const mix=buildPracticeRound(scope,items,selected);
        const result=validateAssessment(mix);
        assert(result.ok,JSON.stringify(result.errors));
        assert.deepEqual(result.value.questions.map(q=>q.sourceAssessmentId+"::"+q.sourceQuestionId),selected);
        assert(result.value.questions.every(q=>available.some(a=>a.id===q.sourceAssessmentId)));
      }
    }
    const bad=list.find(a=>!matchesScope(a,scope)&&a.questionIds.length);
    assert.equal(buildPracticeRound(scope,items,[bad.id+"::"+bad.questionIds[0]]),null);
    assert.equal(practiceSelection(scope,list,{},"weak",20).length,0);
  }
  const single={studyYear:"year1",semester:"hs",examPreparation:{mode:"singleExam",selectedExams:["eMC2"]}};
  assert.equal(exerciseExamFilter("HS2025",single),"eMC2");
  assert.equal(exerciseExamFilter("HS2025",single,"eMC1"),"eMC1");
  assert.equal(exerciseExamFilter("HS2025",single,null),null);
  assert.equal(exerciseExamFilter("FS2027",single),null);
  assert.equal(exerciseExamFilter("FS2026",single,"eMC2"),null);
  const first=exerciseExamPools("HS2025",null,list);
  const third=exerciseExamPools("HS2026",null,list);
  assert.deepEqual(first.map(x=>[x.exam,x.blocks]),[["eMC1",["1"]],["eMC2",["2","3","4"]]]);
  assert.deepEqual(third.map(x=>[x.exam,x.blocks]),[["eMC1",["1","2","3"]]]);
  assert(!third[0].sources.some(a=>first[0].sources.includes(a)));
  assert.deepEqual(exerciseExamPools("FS2026","eMC3",list).map(x=>x.blocks),[["5","7","8"]]);
  assert.deepEqual(exerciseExamPools("HS2026","eMC2",list),[]);
  assert.deepEqual(exerciseExamPools("HS2025",null,[]),[]);
  assert.deepEqual(exerciseExamPools("",null,list),[]);
  const self={id:"altfragen_j4_ekp_selbsttest",active:true,block:"EKP",questionIds:Array.from({length:123},(_,i)=>String(i))};
  const past={...self,id:"altfragen_j4_ekp_altpruefungen",block:"Altfragen"};
  const ekp=exerciseExamPools("EKP",null,[...list,past,self]);
  assert.deepEqual(ekp,[{id:self.id,exam:"EKP",sources:[self],blocks:[]}]);
  assert.deepEqual(exerciseExamPools("EKP",null,[past,{...self,active:false}]),[]);
  assert.deepEqual(exerciseExamPools("EKP","eMC1",[self]),[]);
  assert.deepEqual(exerciseExamPools("EKP",null,[{...self,block:"Altfragen"},past]),[]);
  assert.deepEqual(exerciseExamPools("EKP",null,[{...self,questionIds:[]}]),[]);
  assert.equal(formatBlockLabel(self.block),"EKP");
  assert.equal(blockColor(self.block),"var(--atlas-violet)");
  const history=Object.fromEntries(self.questionIds.slice(0,40).map(id=>[id,{seen:1,lastCorrect:false}]));
  for (const {size} of practiceDepths) {
    const counts=roundCounts(ekp[0].sources,{[self.id]:{questionStats:history}},size);
    for (const kind of ["random","adaptive","unseen","weak"]) {
      const selected=chooseRound(self.questionIds,id=>history[id],kind,size);
      assert.equal(counts[kind],size);
      assert.equal(new Set(selected).size,size);
      if (kind==="weak") assert(selected.every(id=>history[id]));
      if (kind==="unseen") assert(selected.every(id=>!history[id]));
    }
  }
  assert.deepEqual(exerciseExamPools("HS2026",null,[self,past]),[]);
  for (const pool of [...first,...third]) {
    const selected=practiceSelection(practiceScope(pool.id),pool.sources,{},"adaptive",35);
    assert.equal(selected.length,35);
    const round=buildPracticeRound(practiceScope(pool.id),items,selected);
    assert(round.questions.every(q=>pool.sources.some(a=>a.id===q.sourceAssessmentId)));
  }
  const scope=practiceScope("block-readiness:j2-block1");
  const example=items.find(a=>matchesScope(a,scope));
  for (const patch of [{active:false},{block:"Altfragen"},{lectureCode:"3D-MC"},
    {id:"altfragen_j4_ekp_selbsttest"},{block:"Block 1"}]) {
    const outsider={...example,...patch};
    assert(!matchesScope(outsider,scope),JSON.stringify(patch));
    assert.equal(buildPracticeRound(scope,[outsider],[outsider.id+"::"+outsider.questions[0].id]),null);
  }
  const clock=Date.UTC(2026,11,16,10);
  const questionIds=Array.from({length:200},(_,i)=>String(i));
  const stats=Object.fromEntries(questionIds.slice(50).map(q=>[q,{
    seen:2,lastCorrect:Number(q)>=100,spacedCorrect:Number(q)<150?0:2,
    nextReviewAt:new Date(clock+(Number(q)<150?-1000:1000)).toISOString()
  }]));
  const synthetic=[{...example,id:"fixture",questionIds}];
  for (const [limit,expected] of [[15,[6,5,3,1]],[20,[8,6,4,2]],[35,[14,11,7,3]]]) {
    const round=practiceSelection(scope,synthetic,{fixture:{questionStats:stats}},"adaptive",limit,clock);
    const counts=[0,0,0,0];
    for(const key of round) counts[Math.floor(Number(key.split("::")[1])/50)]++;
    assert.deepEqual(counts,expected);
  }
  const ids=practiceSelection(scope,list,{},"adaptive",35);
  assert.equal(ids.length,35);
  assert.equal(buildPracticeRound(scope,items,[ids[0],ids[0]]),null);
  assert.equal(buildPracticeRound(scope,items,[...ids,"extra"]),null);
  const mix=buildPracticeRound(scope,items,ids);
  const origin=mix.questions[0].sourceAssessmentId;
  const sourceSession={questionOrder:["keep-me"],currentQuestionIndex:0};
  saveActiveQuizSession(origin,sourceSession);
  const rows=mix.questions.map((question,i)=>({question,correct:i!==0,
    answer:i>=20 ? {} : question.type==="A" ? {selected:"A"} :
      {kprim:Object.fromEntries(question.options.map(o=>[o.id,true]))}}));
  const attempt={id:"test-1",completedAt:new Date().toISOString(),score:95,
    questionResults:rows.map(r=>({questionId:r.question.id,answer:r.answer,status:r.correct?"correct":"wrong",points:r.correct?1:0}))};
  recordAttempt(mix,attempt,rows);
  const progress=getAllProgress();
  assert.equal(progress[origin].activeSession.questionOrder[0],"keep-me");
  for (const [i,q] of mix.questions.entries()) {
    const p=progress[q.sourceAssessmentId];
    assert.equal(p?.questionStats[q.sourceQuestionId]?.seen||0,i<20?1:0);
    assert.equal(p?.questionHistory?.[q.sourceQuestionId]?.length||0,i<20?1:0);
  }
  const blockList=list.filter(a=>matchesScope(a,scope));
  const data=catalogInsights([...blockList,...blockList],progress);
  assert.equal(data.totals.seen,20);
  assert.equal(data.first.known,20);
  assert.equal(data.last.known,20);
  assert.equal(data.points.coverage,60*20/data.totals.total);
  assert.equal(data.points.latest,25*19/100);
  assert.equal(data.points.first,15*19/100);
  assert.equal(data.index,10);
  assert.equal(examInsights(list,progress,scope.year,scope.exam).totals.seen,20);
  assert.equal(examInsights(list,progress,"year1",scope.exam).totals.seen,0);
  assert.deepEqual(practiceSelection(scope,list,progress,"weak",35),[ids[0]]);
  assert(!practiceSelection(scope,list,progress,"unseen",35).some(id=>ids.slice(0,20).includes(id)));
  // Discarding a mixed exam must leave each source's history, including
  // the independent lecture draft, identical and preserve the full score.
  const {openRounds}=require("../lib/learningActions");
  const examId=practiceExamId(scope.year,scope.exam);
  const draft={assessmentId:examId,roundId:"mixed",mode:"exam",questionOrder:ids,currentQuestionIndex:1,
    startedAt:"2026-12-24T12:15:00.000Z",lastOpenedAt:"2026-12-24T12:16:00.000Z",
    answers:{[ids[0]]:{selected:"A"}}};
  const before=examInsights(list,progress,scope.year,scope.exam);
  saveActiveQuizSession(examId,draft);
  assert.ok(openRounds(list,getAllProgress()).some(r=>r.id===examId));
  assert.ok(clearActiveQuizSession(examId,draft));
  const after=getAllProgress();
  assert.equal(openRounds(list,after).some(r=>r.id===examId),false);
  assert.equal(after[examId].lastScore,null);
  assert.deepEqual(after[examId].attempts,[]);
  assert.deepEqual(after[examId].questionStats,{});
  assert.deepEqual(examInsights(list,after,scope.year,scope.exam),before);
  delete after[examId];
  assert.deepEqual(after,progress);
  console.log("Passed: closing a mixed exam keeps scores, source data and active lecture intact.");
  console.log("Passed",list.length,"catalogues,",blocks.length,"blocks,",scopes.size-blocks.length,
    "exams, three depths, timing, source records, incomplete answers, year separation, deduplication and resume.");
}
main().catch(e=>{console.error(e);process.exitCode=1});
