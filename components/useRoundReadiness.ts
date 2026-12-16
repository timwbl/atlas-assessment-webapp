"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { roundCatalogs, roundExam } from "@/lib/readinessCatalog";
import { compareRound, type ReadinessImpact } from "@/lib/readinessImpact";
import { saveReadiness } from "@/lib/readinessPreview";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT } from "@/lib/altfragenAccess";
import type { Assessment, AssessmentProgress, QuizAttempt } from "@/lib/types";

export function useRoundReadiness(assessment:Assessment,owner:string|undefined,preview:boolean) {
  const scope=useMemo(()=>owner && !preview ? roundExam(assessment) : null,[assessment,owner,preview]);
  type Catalogs=Awaited<ReturnType<typeof roundCatalogs>>;
  const lastCaptured=useRef("");
  const request=useRef<Promise<Catalogs | null> | null>(null);
  const [result,setResult]=useState<{id:string;impact:ReadinessImpact|null}>();
  // Fetch only summaries while answering, never hold up saving or grading.
  useEffect(()=>{
    if (!scope) return;
    function prepare() {
      request.current=scope && owner===getStoredSession()?.user.id ? roundCatalogs(scope).catch(()=>null) : null;
    }
    prepare();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,prepare);
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,prepare);
    return ()=>{
      request.current=null;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,prepare);
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,prepare);
    };
  },[scope,owner]);

  function capture(attempt:QuizAttempt) {
    if (!scope || !owner) return;
    const target=scope, account=owner;
    return async (before:Record<string,AssessmentProgress>,after:Record<string,AssessmentProgress>)=>{
      lastCaptured.current=attempt.id;
      let comparison=null;
      try {
        const catalogs=await request.current ?? await roundCatalogs(target);
        if (getStoredSession()?.user.id!==account || lastCaptured.current!==attempt.id) return;
        comparison=compareRound(target,catalogs,assessment,before,after,attempt.completedAt);
        if (comparison) saveReadiness(account,target.term.id+":"+target.exam,comparison.current);
      } catch { /* Do not substitute an estimated gain for a failed comparison. */ }
      if (lastCaptured.current===attempt.id && getStoredSession()?.user.id===account) setResult({id:attempt.id,impact:comparison?.impact ?? null});
    };
  }
  return {capture,forAttempt:(id:string)=>!scope ? undefined : result?.id===id ? result.impact : "loading" as const};
}
