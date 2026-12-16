import { canAccessAltfragen } from "./altfragenAccess";
import { loadAssessmentSummaries, loadEkpSelfTestSummary, loadProtectedAltfragenSummaries } from "./assessmentClient";
import { blockMatchesExam, catalogMatchesExam, examPool, type AltfragenExamId } from "./altfragenCatalog";
import { ekpCatalog } from "./ekpAltfragen";
import { examTerms, type ExamTerm } from "./examSemester";
import { practiceBlock, practiceScope } from "./practicePool";
import { isAltfragenValue, isThreeDContent } from "./studyProgram";
import type { Assessment, AssessmentSummary } from "./types";

export type ExamScope={term:ExamTerm; exam:AltfragenExamId};
export type Supplement={access:boolean;extra:AssessmentSummary[];error?:boolean};

export function examFamily(term:ExamTerm) {
  return term.year==="year1" ? "year1" : term.year==="year4" ? "ekp" :
    term.year==="year2" && term.semester==="hs" ? "mc1" : undefined;
}

export async function readinessSupplement(family:ReturnType<typeof examFamily>):Promise<Supplement> {
  const access=await canAccessAltfragen({strict:true});
  const rows=access && family ? await loadProtectedAltfragenSummaries(family) : [];
  return {access,extra:rows.flatMap(row=>row.assessment ? [row.assessment] : [])};
}

export function readinessCatalogs(base:AssessmentSummary[], supplement:Supplement | null) {
  const unique=new Map<string,AssessmentSummary>();
  for (const row of [...base,...(supplement?.extra || [])]) {
    if (row.active!==false && !isThreeDContent(row) && (supplement?.access || !isAltfragenValue(row.block))) {
      unique.set(row.id,row);
    }
  }
  return [...unique.values()];
}

// The round decides the exam, even when the profile currently selects another semester.
export function roundExam(item:Assessment):ExamScope | null {
  const pool=practiceScope(item.id) || examPool(item.id);
  const ekp=ekpCatalog(item.id) || (item.id.startsWith("atlas_day_") && ekpCatalog(item.questions[0]?.sourceAssessmentId || ""));
  const block=practiceBlock(item);
  for (const term of examTerms) for (const exam of term.exams) {
    if (pool ? pool.year===term.year && pool.exam===exam : ekp ? exam==="EKP" :
      isAltfragenValue(item.block) ? catalogMatchesExam(item,term.year,exam) :
      block && blockMatchesExam(block,term.year,exam)) return {term,exam};
  }
  return null;
}

// Only load the relevant exam family. The same list and timestamp are used
// on both sides of a submission, even if cloud sync completes during review.
export async function roundCatalogs({term}:ExamScope) {
  const [base,supplement,self]=await Promise.all([
    loadAssessmentSummaries(),readinessSupplement(examFamily(term)),
    term.year==="year4" ? loadEkpSelfTestSummary() : null
  ]);
  const catalogs=readinessCatalogs(base.flatMap(row=>row.assessment ? [row.assessment] : []),supplement);
  if (self) catalogs.push(self);
  return catalogs;
}
