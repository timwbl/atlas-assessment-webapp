"use client";

import { useEffect, useMemo } from "react";
import { lastReadiness, saveReadiness, type ReadinessOverview } from "@/lib/readinessPreview";
import { currentPlan } from "@/lib/plusClient";

// Preview data is for display only. Never feed it back into scoring or use
// the temporary practice-only value while protected sources are pending.
export function useReadinessPreview(owner:string, scope:string, data:ReadinessOverview | null, pending:boolean) {
  const cached=useMemo(()=>pending ? lastReadiness(owner,scope) : null,[owner,scope,pending]);
  useEffect(()=>{
    if (!pending && data) saveReadiness(owner,scope,data.totals.total ? data : null);
  },[owner,scope,data,pending]);
  const plan=currentPlan();
  if (cached?.sources.past.total && (plan.mode==="free" || (plan.mode==="plus" && !plan.approved))) return null;
  return cached;
}
