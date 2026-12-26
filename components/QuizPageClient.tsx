"use client";

import { QuizEngine } from "./QuizEngine";
import { StudyAssessment } from "./StudyAssessment";
import { matchesReview } from "@/lib/training";
import { getProgressSnapshot } from "@/lib/progressStore";
import type { Assessment, QuickTrainingType, QuizMode } from "@/lib/types";

type Props = {
  id:string;
  mode:QuizMode;
  resume:boolean;
  quick:QuickTrainingType;
  selectedIds?:string[];
  unsureOnly?:boolean;
  limit:number;
};

export function QuizPageClient({id,mode,resume,quick,selectedIds,unsureOnly,limit}:Props) {
  return <StudyAssessment id={id} round={quick==="single"?"single":resume?"resume":"start"}>
    {(assessment: Assessment)=>{
      const stats=getProgressSnapshot()[id]?.questionStats;
      const ids=unsureOnly?assessment.questions.filter(q=>matchesReview(stats?.[q.id],"weak",true)).map(q=>q.id):selectedIds;
      return <QuizEngine key={assessment.id} assessment={assessment} initialMode={mode}
        selectedIds={ids} limit={limit} quick={quick} resume={resume}/>;
    }}
  </StudyAssessment>;
}
