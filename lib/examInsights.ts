import { blockMatchesExam, catalogMatchesExam, examPoolId, type AltfragenExamId } from "./altfragenCatalog";
import { practiceBlock } from "./practicePool";
import { isAltfragenValue, type StudyYear } from "./studyProgram";
import { learningStage, stages, type Stage } from "./training";
import type { AssessmentProgress, AssessmentSummary, QuestionHistory, RecentResponse } from "./types";

export function recentAnswers(...sources:(RecentResponse[]|undefined)[]) {
  const unique = new Map<string,RecentResponse>();
  for(const rows of sources) for(const row of rows || []) {
    unique.set(JSON.stringify([row.attemptId,row.questionId]),row);
  }
  return [...unique.values()].sort((a,b)=>b.completedAt.localeCompare(a.completedAt)).slice(0,100);
}

export function answersIn(history?:QuestionHistory):RecentResponse[] {
  return Object.entries(history || {}).flatMap(([questionId,visits])=>visits.map(visit=>({
    questionId,attemptId:visit.attemptId,completedAt:visit.completedAt,correct:visit.status==="correct"
  })));
}

function observed(progress:AssessmentProgress) {
  const records=answersIn(progress.questionHistory);
  for(const round of progress.attempts) {
    for(const row of round.questionResults || []) {
      if (!row.answer.selected && Object.keys(row.answer.kprim || {}).length!==4) continue;
      records.push({questionId:row.questionId,attemptId:round.id,completedAt:round.completedAt,correct:row.status==="correct"});
    }
  }
  return recentAnswers(progress.recentResponses,records);
}

type Counts={total:number; seen:number; solid:number; weak:number; due:number};
function empty():Counts {return {total:0,seen:0,solid:0,weak:0,due:0};}
function add(counts: Counts,stage:Stage) {
  counts.total++;
  if(stage!=="Ungesehen")counts.seen++;
  if(stage==="Gefestigt")counts.solid++;
  if(stage==="Unsicher")counts.weak++;
  if(stage==="Wieder fällig")counts.due++;
}
function priority(c:Counts) {
  return Math.min(c.weak,6)*4 + Math.min(c.due,4)*3 + Math.min(c.total-c.seen,8);
}

export function examInsights(catalogs:AssessmentSummary[], all:Record<string,AssessmentProgress>,
  year:StudyYear,exam:AltfragenExamId,now=Date.now()) {
  const matching=catalogs.filter(catalog=>{
    if(catalog.active===false) return false;
    if(isAltfragenValue(catalog.block)) return catalogMatchesExam(catalog,year,exam);
    const block=practiceBlock(catalog);
    return !!block && blockMatchesExam(block,year,exam);
  });
  return catalogInsights(matching,all,now,{year,exam});
}

// Only original catalogues enter the denominator. A single question can be
// answered in many different rounds without becoming multiple questions.
export function catalogInsights(catalogs:AssessmentSummary[], all:Record<string,AssessmentProgress>,
  now=Date.now(),scope?:{year:StudyYear;exam:AltfragenExamId}) {
  const exam=scope?.exam;
  const totals=empty(),practice=empty(),past=empty(),self=empty();
  const byStage=Object.fromEntries(stages.map(name=>[name,0])) as Record<Stage,number>;
  const groups=new Map<string,Counts>();
  const options:{id:string;title:string;counts:Counts}[]=[];
  const recent:RecentResponse[]=[];
  const first={known:0,correct:0};
  for (const catalog of new Map(catalogs.map(c=>[c.id,c])).values()) {
    if (catalog.active===false) continue;
    const alt=isAltfragenValue(catalog.block);
    const progress=all[catalog.id];
    const counts=empty();
    const category=!alt ? practice : catalog.id==="altfragen_j4_ekp_selbsttest" ? self : past;
    const label=alt ? catalog.title : [catalog.block,catalog.subject].filter(Boolean).join(" · ");
    const group=groups.get(label) || empty();
    groups.set(label,group);
    const valid=new Set(catalog.questionIds);
    const answers=progress ? observed(progress).filter(row=>valid.has(row.questionId)) : [];
    const oldest=new Map<string,RecentResponse>();
    const visits=new Map<string,number>();
    for(const row of answers){
      oldest.set(row.questionId,row);
      visits.set(row.questionId,(visits.get(row.questionId)||0)+1);
      recent.push({...row,questionId:catalog.id+":"+row.questionId});
    }
    for(const id of valid) {
      const stat=progress?.questionStats[id];
      const stage=learningStage(stat,now);
      byStage[stage]++;
      for(const bucket of [counts,totals,category,group]) add(bucket,stage);
      if(!stat?.seen)continue;
      const initial=stat.firstCorrect ?? (stat.wrong===0 && stat.correct===stat.seen ? true : stat.correct===0 && stat.wrong===stat.seen ? false : stat.seen===visits.get(id) ? oldest.get(id)?.correct : undefined);
      if(initial!==undefined){first.known++;first.correct+=Number(initial);}
    }
    if(counts.total && (!alt || exam==="EKP")) options.push({id:catalog.id,title:catalog.title,counts});
  }
  if(scope && scope.exam!=="EKP" && past.total) options.push({id:examPoolId(scope.year,scope.exam),title:"Altfragen · "+exam,counts:past});
  const latest=recentAnswers(recent);
  const last={known:latest.length,correct:latest.filter(row=>row.correct).length};
  const sorted=options.sort((a,b)=>priority(b.counts)-priority(a.counts) || b.counts.total-a.counts.total);
  const today=sorted.find(o=>o.counts.total>=20 && !all[o.id]?.activeSession) ||
    sorted.find(o=>!all[o.id]?.activeSession) || sorted[0];
  // This is a transparent study indicator, never a pass probability.
  const index=totals.seen>=20 && last.known>=20 && first.known>=20
    ? Math.round(50*totals.solid/totals.total + 30*last.correct/last.known + 20*first.correct/first.known) : null;
  return {totals,practice,past,self,byStage,groups:[...groups].sort(([a],[b])=>a.localeCompare(b,"de",{numeric:true})),first,last,index,today};
}
