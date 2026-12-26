// Run at the project root using Node 22. All records are public or synthetic.
require("./ts-loader.cjs");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {target,make,session}=require("./fixture.cjs");
const {validateAssessment}=require("../../lib/assessmentValidator");
const {loadAssessmentFiles}=require("../../lib/serverAssessments");
const {summarizeAssessment,normalizeLoadedAssessmentSummaries}=require("../../lib/assessmentSummary");
const {searchLectures,learningTag}=require("../../lib/lectureSearch");
const {sourceDetails,learningDescription}=require("../../lib/learningSources");
const {getAssessmentSubject}=require("../../lib/assessmentCatalog");
const {studyActions}=require("../../lib/learningActions");
const {resolveTerm,returnToLibrary,readTab,writeTab}=require("../../lib/learningLocation");
const {practiceScope,practiceSelection,buildPracticeRound}=require("../../lib/practicePool");
const {canRestore}=require("../../lib/roundStart");
const {createSessionQuestions,restoreSessionQuestions}=require("../../lib/sessionQuestions");
const {analyzeAssessmentResults}=require("../../lib/assessmentAnalysis");
const {journalTopics}=require("../../lib/journalTopics");
const {matchesStudyProfile,settingsForSemester,defaultStudySettings}=require("../../lib/studyProgram");
const {optionKey,stableAnswer,stableOptionId,evaluateQuestion,buildResultRows,scorePercent,reviewState}=require("../../lib/score");
const {findCandidateSummaries}=require("../../lib/summaryLinks");
const {DOWNLOAD_SEMESTERS,downloadBlocksForSemester}=require("../../lib/summaryDownloads");
const {isProtectedAltfragenCatalog}=require("../../lib/altfragenCatalog");
const curated=require("../../lib/lectureSources.json");
const output={};
const ids=items=>items.map(a=>a.id);
const search=(a,v)=>ids(searchLectures(a,v));
const topics=["J2","Block 1","KV16","β-Oxidation","β-oxidation"];
function testCatalog(files){
  const real=files.filter(x=>x.assessment);
  const control=process.env.UX_BASE&&path.resolve(process.env.UX_BASE);
  const validator=control?require(path.join(control,"lib/assessmentValidator")):{validateAssessment};
  const beforeLinks=control?require(path.join(control,"lib/summaryLinks")).findCandidateSummaries:null;
  const summaryFiles=DOWNLOAD_SEMESTERS.flatMap(term=>downloadBlocksForSemester(term.id).map(block=>({
    id:block.id,blockId:block.id,semester:term.id,uploadDate:"2026-12-21",title:block.title,
    description:block.subtitle||"",blockTitle:block.title,fileName:"local.pdf"
  })));
  let count=0,questions=0,combinations=0,links=0,notes=0;
  const seen=new Set();
  for(const {assessment:a,file} of real){
    const fileName="public/assessments/"+file;
    const bytes=fs.readFileSync(fileName);
    if(control)assert.ok(bytes.equals(fs.readFileSync(path.join(control,fileName))),file+" changed");
    const raw=JSON.parse(bytes);
    const original=validator.validateAssessment(raw).value;
    assert.ok(!isProtectedAltfragenCatalog(a.id));
    assert.deepEqual(a.questions,original.questions,file);
    assert.deepEqual(a.learningObjectives,original.learningObjectives,file);
    assert.equal(getAssessmentSubject(a),getAssessmentSubject(original),file);
    assert.equal(a.subject,original.subject,file);
    assert.ok(!seen.has(a.id));seen.add(a.id);
    if(curated[a.id]){
      assert.equal(a.sourceSummary,"");
      assert.ok(a.sourceCitation && sourceDetails(a).length>=2);
      assert.equal(learningDescription(original),"",file);
      count++;
    }
    assert.doesNotMatch([learningDescription(a),...sourceDetails(a)].join(" "),/\.(pdf|srt|vtt|docx|pptx)\b|einzeln gelesen|richtige Schlüssel erhalten/i,file);
    const metadata=summarizeAssessment(a);
    assert.equal(metadata.sourceSummary,"");
    for(const shape of [raw,{file,assessment:raw},{file,assessment:{...metadata,sourceSummary:original.sourceSummary}},{...metadata,sourceSummary:undefined}]){
      const [row]=normalizeLoadedAssessmentSummaries([shape]);
      assert.equal(row.assessment?.id,a.id,file);
      assert.equal(row.assessment?.sourceSummary,"",file);
      assert.equal(row.assessment?.subject,a.subject,file);
      assert.deepEqual(row.assessment?.questionIds,ids(a.questions),file);
    }
    if(beforeLinks){
      const before=ids(beforeLinks(original,summaryFiles)),now=ids(findCandidateSummaries(a,summaryFiles));
      assert.deepEqual(now,before,file+" summary routing");links+=now.length;
    }
    questions+=a.questions.length;
    const current=createSessionQuestions(a.questions);
    const order=Object.fromEntries(current.map(q=>[q.id,q.options.map(stableOptionId)]));
    const restored=restoreSessionQuestions(a.questions,ids(current),order);
    current.forEach((q,i)=>{
      if(q.structuredExplanation?.sourceNote)notes++;
      assert.deepEqual(q.options.map(stableOptionId),restored[i].options.map(stableOptionId));
      assert.deepEqual(q.options.map(o=>o.displayId),restored[i].options.map(o=>o.displayId));
      const check=answer=>{
        const stable=stableAnswer(q,answer);
        assert.deepEqual(evaluateQuestion(q,answer),evaluateQuestion(restored[i],stable));
        assert.deepEqual(evaluateQuestion(q,answer),evaluateQuestion(a.questions[i],stable));
        combinations++;
      };
      check({});
      if(q.type==="A"){
        q.options.forEach(o=>check({selected:optionKey(o)}));
      }else{
        // Each statement can be true, false or open, including partial input.
        for(let mask=1;mask<3**q.options.length;mask++){
          const kprim={};
          q.options.forEach((o,index)=>{const v=Math.floor(mask/3**index)%3;if(v)kprim[optionKey(o)]=v===2});
          check({kprim});
        }
      }
    });
  }
  assert.equal(count,Object.keys(curated).length);
  if(control){assert.equal(real.length,246);assert.equal(questions,5116)}
  output.catalog={sets:real.length,questions,combinations,curated:count,sourceNotes:notes,links,baseline:!!control};
  return real.map(x=>summarizeAssessment(x.assessment));
}

function testSearch(items){
  const y2=settingsForSemester(defaultStudySettings(false),"hs","year2");
  const y1=settingsForSemester(y2,"hs","year1");
  const all=items.filter(a=>matchesStudyProfile(a,y2));
  const one=items.filter(a=>matchesStudyProfile(a,y1));
  const a=searchLectures(all,"KV16");
  assert.equal(a.length,2);
  assert.equal(a[0].id,target.id);assert.match(a[1].title,/Membrantransport II/);
  for(const term of [" KV 16  ","kv16","kV  0016","KV-016","KV Nr. 16","KV_16","kv.16"]){
    assert.deepEqual(search(all,term),ids(a));
    assert.deepEqual(search(all.filter(x=>x.block===target.block),term),[target.id]);
  }
  for(const term of ["KV14/15","KV15","kv 014 / kv 15"])assert.ok(searchLectures(all,term).some(x=>/14.*15/.test(x.lectureCode)));
  assert.equal(search(all,"Herzmetabolismus")[0],target.id);
  assert.equal(search(all,"kv16 herzmetabolismus")[0],target.id);
  assert.equal(search(all,"KV999999").length,0);
  assert.equal(search(all,"  ").length,all.length);
  assert.equal(search(all,"_#?").length,0);
  assert.ok(one.length&&search(one,"KV1").length);
  for(const t of ["J2","KV14/15","Block 1","Vorlesung.pdf","HS 2026","K-prim","EKP-Unterlagen.vtt"])assert.equal(learningTag(t),false,t);
  const synthetic=["KV","KVB","KVC","KVP","SV","KVSW","KVBS"].map((id,i)=>({
    ...a[0],id,lectureCode:id+"007",tags:["J2","Atemzüge","Redaktion.pdf"],title:"Ösophagus "+i,
    subject:"Physiologie",sourceSummary:"KV16 EindeutigesFremdwort"
  }));
  for(const x of synthetic)assert.deepEqual(search(synthetic,x.id+" 7"),[x.id]);
  for(const word of ["oesophagus","OSOPHAGUS","atemzuege","Physiologie"])assert.equal(search(synthetic,word).length,synthetic.length,word);
  for(const word of ["KV16","EindeutigesFremdwort","Redaktion.pdf","J2"])assert.deepEqual(search(synthetic,word),[]);
  assert.deepEqual(search([{...a[1],id:"double",lectureCode:"KV16/17"},a[0]],"kv16"),[target.id,"double"]);
  const ekp={...a[0],id:"altfragen_j4_ekp_selbsttest",lectureCode:"EKP",title:"EKP · Selbsttestfragen",block:"EKP"};
  assert.deepEqual(search([ekp],"EKP"),[ekp.id]);
  output.search={first:one.length,third:all.length,KV16:a.map(x=>[x.block,x.title])};
}

function testContext(items){
  const y2=settingsForSemester(defaultStudySettings(false),"hs","year2");
  const prev={year:"year1",semester:"FS2026"};
  const resolve=query=>resolveTerm(new URLSearchParams(query),y2,prev);
  assert.deepEqual(resolve(""),prev);
  assert.deepEqual(resolve("semester=HS2026"),{year:"year2",semester:"HS2026"});
  assert.deepEqual(resolve("year=year4"),{year:"year4",semester:""});
  assert.deepEqual(resolve("year=year1&semester=HS2026"),{year:"year1",semester:""});
  assert.equal(y2.studyYear,"year2");
  const tab=new Map();
  global.window={};
  global.sessionStorage={getItem:k=>tab.get(k),setItem:(k,v)=>tab.set(k,v)};
  writeTab("a","term",prev);writeTab("a","return",{id:target.id,query:"?q=KV+16&page=2"});
  assert.deepEqual(readTab("a","term"),prev);assert.equal(readTab("b","term"),undefined);
  assert.equal(returnToLibrary("a",target.id,"/"),"/assessments?q=KV+16&page=2");
  assert.equal(returnToLibrary("b",target.id,"/"),"/");
  delete global.window;delete global.sessionStorage;
  const full=validateAssessment(target).value;
  const active=session(target,3,5);
  assert.equal(canRestore(full,active),true);
  for(const patch of [{questionOrder:[]},{questionOrder:[...active.questionOrder,"absent"]},
    {currentQuestionIndex:5},{assessmentId:"wrong"},{questionOrder:[active.questionOrder[0],active.questionOrder[0]]},
    {optionOrder:{[active.questionOrder[0]]:["missing"]}},{answers:{[active.questionOrder[0]]:{selected:"invalid"}}}]){
    assert.equal(canRestore(full,{...active,...patch}),false);
  }
  const {seed}=make({open:"short"});
  const progress=JSON.parse(seed.local["atlas-assessment-progress-v1:ekp:"+seed.id]);
  const included=items.filter(a=>matchesStudyProfile(a,y2));
  const result=studyActions(included,progress);
  assert.equal(result.rounds[0].label,"Frage 4 von 5");assert.equal(result.rounds[0].id,target.id);
  assert.equal(result.rounds.length,2);assert.equal(result.review.length,3);
  assert.equal(studyActions(included,{}).rounds.length,0);
  for(const item of result.review){
    const p=new URL(item.href,"http://127.0.0.1:49382").searchParams;
    const scope=practiceScope(item.id),amount=Number(p.get("limit"));
    const selected=practiceSelection(scope,included,progress,p.get("quick"),amount,Date.now(),p.get("focus")==="unsure");
    assert.equal(amount,10);assert.equal(new Set(selected).size,amount);
    assert.ok(new Set(selected.map(s=>s.split("::")[0])).size>1);
    for(const pair of selected){
      const [id,q]=pair.split("::"),stat=progress[id].questionStats[q];
      assert.ok(item.kind==="wrong"?stat.lastCorrect===false:item.kind==="marked"?stat.markedForReview:["unsure","guess"].includes(stat.confidence));
    }
    assert.equal(buildPracticeRound(scope,[],selected),null);
  }
  output.rounds=result.review.map(x=>[x.title,x.detail,x.label]);
}

function testResults(){
  const a=validateAssessment(target).value;
  const questions=a.questions.filter(q=>q.type==="A").slice(0,6).map(q=>({...q,tags:topics}));
  const answers={};
  for(const [i,q] of questions.slice(0,5).entries())answers[q.id]={selected:q.options.find(o=>o.correct===(i>=2)).id};
  const rows=buildResultRows(questions,answers);
  assert.equal(scorePercent(rows),50);
  assert.equal(reviewState(rows[5]),"open");
  const analysis=analyzeAssessmentResults(a,rows);
  assert.equal(analysis.weaknesses.length,1);
  assert.deepEqual(analysis.weaknesses[0].relatedQuestions,[1,2]);
  assert.equal(analysis.weaknesses[0].reason,"2 von 5 falsch");
  assert.equal(analysis.weaknesses[0].recommendedAction,"Beide Fragen ansehen");
  const questionStats=Object.fromEntries(questions.slice(0,5).map((q,i)=>[q.id,{seen:i+1,wrong:+(i<2),lastCorrect:i>=2}]));
  const journal=journalTopics({...a,questions},{questionStats},{});
  assert.deepEqual(journal,[{label:"β-Oxidation",count:"2 von 5 falsch",ids:ids(questions.slice(0,2)),action:"Beide Fragen ansehen"}]);
  const one=analyzeAssessmentResults(a,rows.slice(0,1));
  assert.equal(one.weaknesses[0].recommendedAction,"Frage 1 ansehen");
  assert.doesNotMatch(JSON.stringify(one),/J2|Gegenüberstellung|Schwäche/);
  output.review=journal;
}
(async()=>{
  const items=testCatalog(await loadAssessmentFiles());
  testSearch(items);testContext(items);testResults();
  console.log(JSON.stringify(output,null,2));
})().catch(e=>{console.error(e.stack.slice(0,1600));process.exitCode=1});
