"use client";

import { useEffect, useMemo, useState } from "react";
import { useEkpSelfTest } from "./useEkpSelfTest";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT, canAccessAltfragen } from "@/lib/altfragenAccess";
import { isAltfragenValue, isThreeDContent } from "@/lib/studyProgram";
import { loadAssessmentSummaries, loadProtectedAltfragenSummaries } from "@/lib/assessmentClient";
import { getAllProgress, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import type { AssessmentSummary, AssessmentProgress } from "@/lib/types";

export function useLearningCatalog() {
  const [catalogs,setCatalogs] = useState<AssessmentSummary[]>([]);
  const [progress,setProgress] = useState<Record<string,AssessmentProgress>>({});
  const [loading,setLoading] = useState(true);
  const [owner,setOwner] = useState("");
  const [error,setError] = useState("");
  useEffect(() => {
    let version = 0;
    const update = () => {
      setOwner(getStoredSession()?.user.id || "");
      setProgress(getAllProgress());
    };
    async function refresh() {
      const current = ++version;
      const account=getStoredSession()?.user.id || "";
      setCatalogs([]);
      update();
      setLoading(true);
      setError("");
      try {
        const [available,access] = await Promise.all([loadAssessmentSummaries(),canAccessAltfragen({strict:true}).catch(()=>{
          if (version===current) setError("Die Altfragen-Freigabe konnte nicht geprüft werden.");
          return false;
        })]);
        const extra = access ? await loadProtectedAltfragenSummaries().catch(() => {
          if (version === current) setError("Geschützte Kataloge konnten nicht geladen werden.");
          return [];
        }) : [];
        if (current !== version || account!==(getStoredSession()?.user.id || "")) return;
        const unique = new Map<string,AssessmentSummary>();
        for (const {assessment:a} of [...available,...extra]) {
          if (a && a.active !== false && !isThreeDContent(a) && (access || !isAltfragenValue(a.block))) unique.set(a.id,a);
        }
        setCatalogs([...unique.values()]);
      } catch {
        if (current === version) setError("Katalog nicht verfügbar. Versuche es erneut.");
      } finally { if (current === version) setLoading(false); }
    }
    void refresh();
    window.addEventListener(PROGRESS_CHANGED_EVENT, update);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, refresh);
    return () => {
      version++;
      window.removeEventListener(PROGRESS_CHANGED_EVENT, update);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, refresh);
    };
  },[]);
  const ekp=useEkpSelfTest(true);
  const combined=useMemo(()=>ekp.self ? [...catalogs,ekp.self] : catalogs,[catalogs,ekp.self]);
  return {catalogs:combined,progress,loading,owner,error,ekpLoading:ekp.loading,ekpFailed:ekp.failed};
}
