"use client";

import { useEffect, useState } from "react";
import { loadEkpSelfTestSummary, previewEkpSelfTestSummary } from "@/lib/assessmentClient";
import { AUTH_SESSION_CHANGED_EVENT } from "@/lib/supabaseClient";
import type { AssessmentSummary } from "@/lib/types";

export function useEkpSelfTest(enabled:boolean) {
  const [self,setSelf]=useState<AssessmentSummary | null | undefined>(()=>enabled ? previewEkpSelfTestSummary() : undefined);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    if (!enabled) { setSelf(undefined); return; }
    let version=0;
    function load() {
      const request=++version;
      setSelf(previewEkpSelfTestSummary());
      void loadEkpSelfTestSummary().catch(()=>null).then(item=>{
        if (request===version) setSelf(item);
      });
    }
    load();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,load);
    return ()=>{ version++; window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,load); };
  },[enabled,refresh]);
  return {self:enabled ? self : undefined, loading:enabled && self===undefined, retry:()=>setRefresh(n=>n+1)};
}
