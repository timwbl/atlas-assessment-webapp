import { blockMatchesExam, catalogMatchesExam, examPoolId, type AltfragenExamId } from "./altfragenCatalog";
import { isEkpSelfTest, isEkpExercise } from "./ekpAltfragen";
import { practiceBlock } from "./practicePool";
import { readinessScore } from "./readinessScore";
import { isAltfragenValue, type StudyYear } from "./studyProgram";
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
  const byQuestion = new Map<string, Map<string, RecentResponse>>();
  function add(row:RecentResponse) {
    const visits = byQuestion.get(row.questionId) ?? new Map<string,RecentResponse>();
    visits.set(row.attemptId,row);
    byQuestion.set(row.questionId,visits);
  }
  for (const row of progress.recentResponses || []) add(row);
  for (const round of progress.attempts) {
    for (const row of round.questionResults || []) {
      if (!row.answer.selected && Object.keys(row.answer.kprim || {}).length!==4) continue;
      add({questionId:row.questionId,attemptId:round.id,completedAt:round.completedAt,correct:row.status==="correct"});
    }
  }
  for (const row of answersIn(progress.questionHistory)) add(row);
  return byQuestion;
}

type Counts = {total:number; seen:number; wrong:number};
function empty():Counts {return {total:0,seen:0,wrong:0};}
function priority(c:Counts) {
  return Math.min(c.wrong,6)*4 + Math.min(c.total-c.seen,8);
}

export const READINESS_WEIGHTS = {past:50,practice:50} as const;
export const READINESS_SAMPLE = 100;
export const READINESS_POINTS = {coverage:60, latest:25, first:15} as const;
export type ReadinessComponent = keyof typeof READINESS_POINTS;

function observations() {
  return {first:{known:0,correct:0}, last:{known:0,correct:0}};
}

function sourceReadiness(counts:Counts, {first,last}:ReturnType<typeof observations>) {
  const sample=Math.min(READINESS_SAMPLE,counts.total);
  // Each question counts once for coverage and once per accuracy component.
  // Accuracy earns its full weight once enough different questions are known.
  const points = (result:typeof first, weight:number) =>
    sample ? weight*result.correct/Math.max(sample,result.known) : 0;
  const parts={
    coverage:counts.total ? READINESS_POINTS.coverage*counts.seen/counts.total : 0,
    latest:points(last,READINESS_POINTS.latest),
    first:points(first,READINESS_POINTS.first)
  };
  const early=Math.min(first.known,last.known)<sample;
  const index=readinessScore(parts.coverage+parts.latest+parts.first);
  return {parts,summary:{total:counts.total,seen:counts.seen,first,last,early,index}};
}

export function examInsights(catalogs:AssessmentSummary[], all:Record<string,AssessmentProgress>,
  year:StudyYear,exam:AltfragenExamId) {
  const matching=catalogs.filter(catalog=>{
    if(catalog.active===false) return false;
    if(isEkpExercise(catalog.id)) return year==="year4" && exam==="EKP";
    if(isAltfragenValue(catalog.block)) return catalogMatchesExam(catalog,year,exam);
    const block=practiceBlock(catalog);
    return !!block && blockMatchesExam(block,year,exam);
  });
  return catalogInsights(matching,all,{year,exam});
}

// Only original catalogues enter the denominator. A single question can be
// answered in many different rounds without becoming multiple questions.
export function catalogInsights(catalogs:AssessmentSummary[], all:Record<string,AssessmentProgress>,
  scope?:{year:StudyYear;exam:AltfragenExamId}) {
  const exam=scope?.exam;
  const totals=empty(),practice=empty(),past=empty(),self=empty();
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
    const {first,last}=category===past ? pastVisits : practiceVisits;
    const label=alt || isEkpExercise(catalog.id) ? catalog.title : [catalog.block,catalog.subject].filter(Boolean).join(" · ");
    const group=groups.get(label) || empty();
    groups.set(label,group);
    let history:ReturnType<typeof observed> | undefined;
    for (const id of new Set(catalog.questionIds)) {
      const stat=progress?.questionStats[id];
      let initial=stat?.firstCorrect;
      let latest=stat?.lastCorrect ?? undefined;
      let seen=!!stat?.seen;
      if (progress && (initial===undefined || latest===undefined)) {
        const unanimous=stat?.seen
          ? stat.correct===stat.seen ? true : stat.wrong===stat.seen ? false : undefined
          : undefined;
        initial ??= unanimous;
        latest ??= unanimous;
        if (initial===undefined || latest===undefined) {
          const visits=(history ??= observed(progress)).get(id);
          const sorted=visits && [...visits.values()].sort((a,b)=>b.completedAt.localeCompare(a.completedAt));
          if (sorted?.length) {
            seen=true;
            latest ??= sorted[0].correct;
            if (!stat?.seen || stat.seen===sorted.length) initial ??= sorted[sorted.length-1].correct;
          }
        }
      }
      for (const bucket of [counts,totals,category,group]) {
        bucket.total++;
        bucket.seen+=Number(seen);
        bucket.wrong+=Number(seen && latest===false);
      }
      if (!seen) continue;
      if (initial!==undefined) { first.known++; first.correct+=Number(initial); }
      if (latest!==undefined) { last.known++; last.correct+=Number(latest); }
    }
    if(counts.total && (!alt || exam==="EKP")) options.push({id:catalog.id,title:catalog.title,counts});
  }
  if(scope && scope.exam!=="EKP" && past.total) options.push({id:examPoolId(scope.year,scope.exam),title:"Altfragen · "+exam,counts:past});
  const previous=sourceReadiness(past,pastVisits);
  const exercises=sourceReadiness({
    total:practice.total+self.total,seen:practice.seen+self.seen,wrong:practice.wrong+self.wrong
  },practiceVisits);
  const sources={past:previous.summary,practice:exercises.summary};
  const split=!!sources.past.total && !!sources.practice.total;
  const first={known:pastVisits.first.known+practiceVisits.first.known,
    correct:pastVisits.first.correct+practiceVisits.first.correct};
  const last={known:pastVisits.last.known+practiceVisits.last.known,
    correct:pastVisits.last.correct+practiceVisits.last.correct};
  const sorted=options.sort((a,b)=>priority(b.counts)-priority(a.counts) || b.counts.total-a.counts.total);
  const today=sorted.find(o=>o.counts.total>=20 && !all[o.id]?.activeSession) ||
    sorted.find(o=>!all[o.id]?.activeSession) || sorted[0];
  // A locked or absent family has no weight. An available but unattempted
  // family keeps its weight, so the first answer cannot change the formula.
  function component(key:ReadinessComponent) {
    if (!split) return (past.total ? previous : exercises).parts[key];
    return (READINESS_WEIGHTS.past*previous.parts[key] + READINESS_WEIGHTS.practice*exercises.parts[key])/100;
  }
  const points={coverage:component("coverage"),latest:component("latest"),first:component("first")};
  const index=readinessScore(points.coverage+points.latest+points.first);
  const early=sources.past.early || sources.practice.early;
  return {totals,practice,past,self,sources,split,points,early,
    groups:[...groups].sort(([a],[b])=>a.localeCompare(b,"de",{numeric:true})),first,last,index,today};
}
