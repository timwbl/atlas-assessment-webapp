"use client";

import { useMemo, useRef, useState } from "react";
import { accessGeneration, roundCatalogs, roundExam } from "@/lib/readinessCatalog";
import { compareRound, type ReadinessImpact } from "@/lib/readinessImpact";
import { saveReadiness } from "@/lib/readinessPreview";
import { getStoredSession } from "@/lib/supabaseClient";
import type { Assessment, AssessmentProgress, QuizAttempt } from "@/lib/types";

export function useRoundReadiness(assessment:Assessment,owner:string|undefined,preview:boolean) {
  const scope=useMemo(()=>owner && !preview ? roundExam(assessment) : null,[assessment,owner,preview]);
  const lastCaptured=useRef("");
  const [result,setResult]=useState<{id:string;impact:ReadinessImpact|null}>();
  // The comparison needs the current release only when a round is submitted.
  // Its read is independent of grading and saving the attempt.
  function capture(attempt:QuizAttempt) {
    if (!scope || !owner) return;
    const target=scope, account=owner;
    return async (before:Record<string,AssessmentProgress>,after:Record<string,AssessmentProgress>)=>{
      lastCaptured.current=attempt.id;
      let comparison=null;
      try {
        if (getStoredSession()?.user.id !== account) return;
        const revision=accessGeneration();
        const catalogs=await roundCatalogs(target);
        if (revision!==accessGeneration()) throw new Error("Zugang geändert");
        if (getStoredSession()?.user.id!==account || lastCaptured.current!==attempt.id) return;
        comparison=compareRound(target,catalogs,assessment,before,after,attempt.completedAt);
        if (comparison) saveReadiness(account,target.term.id+":"+target.exam,comparison.current);
      } catch { /* Do not substitute an estimated gain for a failed comparison. */ }
      if (lastCaptured.current===attempt.id && getStoredSession()?.user.id===account) setResult({id:attempt.id,impact:comparison?.impact ?? null});
    };
  }
  return {capture,forAttempt:(id:string)=>!scope ? undefined : result?.id===id ? result.impact : "loading" as const};
}
