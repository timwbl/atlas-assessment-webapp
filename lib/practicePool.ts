import { blockTitle, registeredBlock } from "./blockRegistry";
import { blockMatchesExam, examPool, isProtectedAltfragenCatalog, type AltfragenExamId } from "./altfragenCatalog";
import {
  examsForSemester, isAltfragenValue, isThreeDContent, normalizedBlockId,
  studyProfileForLegacyId, type ExamId, type StudyYear, type UserStudySettings
} from "./studyProgram";
import { EKP_CATALOG, isEkpExercise } from "./ekpAltfragen";
import { chooseRound, matchesReview } from "./training";
import type { Assessment, AssessmentProgress, AssessmentSummary, QuickTrainingType } from "./types";

export type PracticeScope = { id:string; year:StudyYear; exam:AltfragenExamId; block?:string };
export const blockPoolId = (block:string) => `block-readiness:${block}`;
export const practiceExamId = (year:StudyYear,exam:AltfragenExamId) => `exam-readiness:${year}:${exam}`;

// Retain the former block session keys and question IDs so a saved check can be resumed.
export function practiceScope(segment:string):PracticeScope | null {
  // App Router page params can retain encoded colons, API params may be decoded.
  const id = segment.replace(/%3a/gi,":");
  if (id.startsWith("block-readiness:")) {
    const block = id.slice("block-readiness:".length);
    const entry = registeredBlock(block);
    return entry?.atlasId === block ? {id, block, year: entry.studyYear, exam: entry.exam} : null;
  }
  const parts = /^exam-readiness:(year[123]):(eMC[1-4])$/.exec(id);
  if (!parts) return null;
  const pool = examPool(`altfragen_mix_${parts[1]}_${parts[2]}`);
  return pool ? {id,...pool} : null;
}

export function practiceTitle(scope:PracticeScope) {
  return scope.block ? blockTitle(scope.block) : scope.exam;
}

export function isMixedRound(id:string) {
  return id.startsWith("atlas_day_") || !!examPool(id) || !!practiceScope(id);
}

type Source = Pick<AssessmentSummary,"id"|"block"|"title"|"lectureCode"|"active">;

export function practiceBlock(item:Source) {
  if (item.active === false || isAltfragenValue(item.block) || isThreeDContent(item)
    || isProtectedAltfragenCatalog(item.id)) return null;
  return normalizedBlockId(item.block);
}

export function matchesScope(item:Source,scope:PracticeScope) {
  const block = practiceBlock(item);
  return !!block && (scope.block ? scope.block === block : blockMatchesExam(block,scope.year,scope.exam));
}

// undefined follows the profile. An explicit null means "Alle Prüfungen".
export function exerciseExamFilter(semester:string, profile:UserStudySettings, override?:ExamId|null) {
  const term=studyProfileForLegacyId(semester);
  if (!term) return null;
  const preferred=profile.studyYear===term.studyYear && profile.semester===term.semester
    && profile.examPreparation.mode==="singleExam" ? profile.examPreparation.selectedExams[0] : null;
  const exam=override===undefined ? preferred : override;
  return exam && examsForSemester(term.semester,term.studyYear).includes(exam) ? exam : null;
}

// Exam rounds span the whole exam, independently of the lecture search or a
// selected individual block. Do not combine identical exam names across years.
export function exerciseExamPools(semester:string, exam:ExamId|null, catalogs:AssessmentSummary[]) {
  // Keep the original IDs and independent learning histories of both EKP sets.
  if (semester===EKP_CATALOG.title && !exam) {
    return [...new Map(catalogs.filter(c=>isEkpExercise(c.id) && c.active===true &&
      c.block===EKP_CATALOG.title && c.questionIds.length>0).map(c=>[c.id,c])).values()]
      .map(c=>({id:c.id,exam:EKP_CATALOG.title,sources:[c],blocks:[] as string[]}));
  }
  const term=studyProfileForLegacyId(semester);
  if (!term) return [];
  const exams=examsForSemester(term.semester,term.studyYear);
  return exams.flatMap(name=>{
    if (exam && exam!==name) return [];
    const scope=practiceScope(practiceExamId(term.studyYear,name));
    if (!scope) return [];
    const sources=catalogs.filter(item=>matchesScope(item,scope) && item.questionIds.length>0);
    if (!sources.length) return [];
    const blocks=[...new Set(sources.map(item=>String(registeredBlock(practiceBlock(item))!.number)))].sort((a,b)=>a.localeCompare(b,"de",{numeric:true}));
    return [{id:scope.id,exam:name,sources,blocks}];
  });
}

export function practiceSelection(scope:PracticeScope,catalogs:AssessmentSummary[],
  progress:Record<string,AssessmentProgress>,kind:QuickTrainingType,limit:number,now=Date.now(),unsureOnly=false) {
  const pool = new Map<string,{id:string;catalog:string;question:string}>();
  for (const item of catalogs) {
    if (!matchesScope(item,scope)) continue;
    for (const question of item.questionIds) {
      const id = item.id+"::"+question;
      pool.set(id,{id,catalog:item.id,question});
    }
  }
  const items=[...pool.values()];
  if (kind==="wrong" || kind==="marked" || unsureOnly) {
    return items.filter(q=>matchesReview(progress[q.catalog]?.questionStats[q.question], kind, unsureOnly))
      .slice(0,limit).map(q=>q.id);
  }
  return chooseRound(items,q=>progress[q.catalog]?.questionStats[q.question],kind,limit,now)
    .map(q=>q.id);
}

export function buildPracticeRound(scope:PracticeScope,items:Assessment[],ids:string[]):Assessment | null {
  if (!ids.length || ids.length>35 || new Set(ids).size!==ids.length) return null;
  const wanted = new Set(ids);
  const questions = new Map<string,Assessment["questions"][number]>();
  const labels = new Map<string,string>();
  for (const source of items) {
    if (!matchesScope(source,scope)) continue;
    for (const question of source.questions) {
      const id = source.id+"::"+question.id;
      if (!wanted.has(id)) continue;
      const objectives = [...new Set([question.learningObjectiveId,...(question.learningObjectiveIds||[])].filter(Boolean))];
      const keys = objectives.map(key=>source.id+"::"+key);
      objectives.forEach((key,i)=>labels.set(keys[i],source.learningObjectives.find(o=>o.id===key)?.text || source.title));
      questions.set(id,{...question,id,...(source.contentVersion ? {sourceVersion:source.contentVersion} : {}),sourceAssessmentId:source.id,sourceQuestionId:question.id,
        learningObjectiveId:keys[0]||"",learningObjectiveIds:keys,blockId:practiceBlock(source)!,lectureId:source.lectureCode});
    }
  }
  if (questions.size!==ids.length) return null;
  return {id:scope.id,block:scope.block ? `Block ${registeredBlock(scope.block)!.number}` : scope.exam,lectureCode:scope.exam,
    title:`${practiceTitle(scope)} · Kurztraining`,sourceSummary:"Übungsfragen aus dem gewählten Bereich",
    questions:ids.map(id=>questions.get(id)!),learningObjectives:[...labels].map(([id,text])=>({id,text}))};
}

export const practiceDepths = [
  {label:"Kurz",size:15,minutes:8},
  {label:"Standard",size:20,minutes:12},
  {label:"Intensiv",size:35,minutes:25}
] as const;

export function practiceDepth(size:number) {
  return practiceDepths.find(d=>d.size===size) || practiceDepths[1];
}

export function estimatedMinutes(size:number,amount:number) {
  const depth=practiceDepth(size);
  return Math.max(1,Math.round(depth.minutes*amount/depth.size));
}

export const practiceHref = (id:string) => "/quiz/"+encodeURIComponent(id);
