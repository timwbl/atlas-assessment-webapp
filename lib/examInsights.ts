import { blockMatchesExam, catalogMatchesExam, examPoolId, type AltfragenExamId } from "./altfragenCatalog";
import { isEkpSelfTest } from "./ekpAltfragen";
import { practiceBlock } from "./practicePool";
import { readinessScore } from "./readinessScore";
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

export const READINESS_WEIGHTS = {past:65,practice:35} as const;
export const READINESS_SAMPLE = 20;
export const READINESS_POINTS = {solid:50, recent:30, first:20} as const;

function observations() {
  return {first:{known:0,correct:0}, recent:[] as RecentResponse[]};
}

function accuracy(answers:RecentResponse[]) {
  return {known:answers.length,correct:answers.filter(row=>row.correct).length};
}

// A few correct answers should neither unlock half the scale nor be hidden.
// Ramp up each accuracy component independently. Repeating a single question
// cannot stand in for answering different questions. Small pools can reach 100.
function sourceReadiness(counts:Counts, {first,recent}:ReturnType<typeof observations>) {
  const latest=recentAnswers(recent);
  const last=accuracy(latest);
  const sample=Math.min(READINESS_SAMPLE,counts.total);
  function points(result:typeof first, weight:number) {
    if (!sample || !result.known) return 0;
    const evidence=Math.min(sample,counts.seen,result.known);
    return weight*result.correct/result.known*(evidence/sample);
  }
  const parts={
    solid:counts.total ? READINESS_POINTS.solid*counts.solid/counts.total : 0,
    recent:points(last,READINESS_POINTS.recent),
    first:points(first,READINESS_POINTS.first)
  };
  const early=Math.min(counts.seen,first.known,last.known)<sample;
  const index=readinessScore(parts.solid+parts.recent+parts.first);
  return {latest,parts,summary:{total:counts.total,seen:counts.seen,first,last,early,index}};
}

export function examInsights(catalogs:AssessmentSummary[], all:Record<string,AssessmentProgress>,
  year:StudyYear,exam:AltfragenExamId,now=Date.now()) {
  const matching=catalogs.filter(catalog=>{
    if(catalog.active===false) return false;
    if(isEkpSelfTest(catalog.id)) return year==="year4" && exam==="EKP";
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
  const pastVisits=observations(), practiceVisits=observations();
  for (const catalog of new Map(catalogs.map(c=>[c.id,c])).values()) {
    if (catalog.active===false) continue;
    const alt=isAltfragenValue(catalog.block);
    const progress=all[catalog.id];
    const counts=empty();
    const category=isEkpSelfTest(catalog.id) ? self : alt ? past : practice;
    // EKP self-tests belong to the practice side.
    const {first,recent}=category===past ? pastVisits : practiceVisits;
    const label=alt || category===self ? catalog.title : [catalog.block,catalog.subject].filter(Boolean).join(" · ");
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
  const previous=sourceReadiness(past,pastVisits);
  const exercises=sourceReadiness({
    total:practice.total+self.total,seen:practice.seen+self.seen,solid:practice.solid+self.solid,
    weak:practice.weak+self.weak,due:practice.due+self.due
  },practiceVisits);
  const sources={past:previous.summary,practice:exercises.summary};
  const split=!!sources.past.total && !!sources.practice.total;
  const first={known:pastVisits.first.known+practiceVisits.first.known,
    correct:pastVisits.first.correct+practiceVisits.first.correct};
  const last=split ? accuracy(recentAnswers(previous.latest,exercises.latest))
    : sources.past.total ? sources.past.last : sources.practice.last;
  const sorted=options.sort((a,b)=>priority(b.counts)-priority(a.counts) || b.counts.total-a.counts.total);
  const today=sorted.find(o=>o.counts.total>=20 && !all[o.id]?.activeSession) ||
    sorted.find(o=>!all[o.id]?.activeSession) || sorted[0];
  // A locked or absent family has no weight. An available but unattempted
  // family keeps its weight, so the first answer cannot change the formula.
  function component(key:keyof typeof READINESS_POINTS) {
    if (!split) return (past.total ? previous : exercises).parts[key];
    return (READINESS_WEIGHTS.past*previous.parts[key] + READINESS_WEIGHTS.practice*exercises.parts[key])/100;
  }
  const points={solid:component("solid"),recent:component("recent"),first:component("first")};
  const index=readinessScore(points.solid+points.recent+points.first);
  const early=sources.past.early || sources.practice.early;
  return {totals,practice,past,self,sources,split,byStage,points,early,
    groups:[...groups].sort(([a],[b])=>a.localeCompare(b,"de",{numeric:true})),first,last,index,today};
}
