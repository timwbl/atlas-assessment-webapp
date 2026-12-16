import { examInsights } from "./examInsights";
import type { ExamScope } from "./readinessCatalog";
import type { Assessment, AssessmentProgress, AssessmentSummary } from "./types";
import { isMixedRound } from "./practicePool";

export type ReadinessImpact = {
  exam:string;
  split:boolean;
  pastOnly:boolean;
  before:number;
  after:number;
  firstSeen:number;
  solidGain:number;
};

type Progress = Record<string,AssessmentProgress>;
export function compareRound(scope:ExamScope, catalogs:AssessmentSummary[], assessment:Assessment,
    before:Progress, after:Progress, completedAt:string) {
  const {term,exam}=scope;
  const now=Date.parse(completedAt);
  const mixed=isMixedRound(assessment.id);
  const sourceIds=mixed ? new Set(assessment.questions.map(q=>q.sourceAssessmentId)) : new Set([assessment.id]);
  const available=new Set(catalogs.map(row=>row.id));
  // A missing source must not be confused with an unchanged readiness.
  if (!Number.isFinite(now) || [...sourceIds].some(id=>!id || !available.has(id))) return null;
  const previous=examInsights(catalogs,before,term.year,exam,now);
  const current=examInsights(catalogs,after,term.year,exam,now);
  if (!current.totals.total) return null;
  const impact:ReadinessImpact={
    exam,split:current.split,pastOnly:!current.split && current.past.total>0,
    before:previous.index,after:current.index,
    firstSeen:current.totals.seen-previous.totals.seen,
    solidGain:current.totals.solid-previous.totals.solid
  };
  return {impact,current};
}
