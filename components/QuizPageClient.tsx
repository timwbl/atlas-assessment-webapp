"use client";

import { useEffect, useState } from "react";
import { AltfragenAccessPanel } from "./AltfragenAccessPanel";
import { findSavedRound } from "@/lib/progressSync";
import { QuizEngine } from "./QuizEngine";
import { PageState } from "./ui/PageState";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT, canAccessAltfragen, isAltfragenAssessment } from "@/lib/altfragenAccess";
import { loadStudyAssessment } from "@/lib/assessmentClient";
import { isEkpSelfTest } from "@/lib/ekpAltfragen";
import { rememberAssessmentLibrarySelectionFromAssessment } from "@/lib/librarySelection";
import { ensureSession,AUTH_SESSION_CHANGED_EVENT } from "@/lib/supabaseClient";
import type { Assessment, QuickTrainingType, QuizMode } from "@/lib/types";

export function QuizPageClient({
  id,
  mode,
  resume,
  quick,
  selectedIds,
  limit
}: {
  id: string;
  mode: QuizMode;
  resume: boolean;
  quick: QuickTrainingType;
  selectedIds?: string[];
  limit: number;
}) {
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [altfragenAccess, setAltfragenAccess] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setAssessment(null);
    setError("");
    setMissing(false);
    void Promise.all([
      loadStudyAssessment(id),
      resume && quick !== "single" ? findSavedRound(id) : true
    ]).then(async ([initial,saved]) => {
        let value=initial;
        if(saved && typeof saved==="object" && (saved.contentVersion||saved.sourceVersions) && value){
          if(saved.sourceVersions||value.contentVersion!==saved.contentVersion||saved.questionOrder.some(id=>!value?.questions.some(q=>q.id===id))){
            const session=await ensureSession();
            const response=await fetch("/api/assessments/"+encodeURIComponent(id),{cache:"no-store",headers:{
              ...(saved.contentVersion?{"X-Atlas-Version":saved.contentVersion}:{}),...(saved.sourceVersions?{"X-Atlas-Sources":encodeURIComponent(JSON.stringify(saved.sourceVersions))}:{}),...(session?{Authorization:"Bearer "+session.access_token}:{})
            }});
            if(!response.ok)throw Error("Ursprungsfassung nicht verfügbar.");
            value=(await response.json()).assessment as Assessment;
          }
          if(value.quiz)value={...value,quiz:{...value.quiz,feedback:saved.feedback||"sofort"}};
        }
        if (!active) return;
        if (!saved) { setMissing(true); return; }
        setAssessment(value);
        if (value) rememberAssessmentLibrarySelectionFromAssessment(value);
      })
      .catch(() => {
        if (active) setError("Die Übung konnte gerade nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.");
      });
    if (!isEkpSelfTest(id)) void refreshAltfragenAccess();
    return () => {
      active = false;
    };
  }, [id, loadVersion, resume, quick]);

  useEffect(() => {
    if (isEkpSelfTest(id)) return;
    function updateAltfragenAccess() {
      void refreshAltfragenAccess();
    }

    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, updateAltfragenAccess);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, updateAltfragenAccess);
    return () => {
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, updateAltfragenAccess);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, updateAltfragenAccess);
    };
  }, [id]);

  async function refreshAltfragenAccess() {
    setAltfragenAccess(await canAccessAltfragen().catch(() => false));
  }

  if (missing) {
    return <main className="shell page-state-shell">
      <section className="card page-state-card">
        <h1>Keine offene Runde gefunden</h1>
        <p>Falls du auf einem anderen Gerät gelernt hast, prüfe dort den Speicherstand und versuche es nochmals.</p>
        <button type="button" className="btn-secondary" onClick={()=>setLoadVersion(n=>n+1)}>Nochmals laden</button>
        <button type="button" className="btn-primary" onClick={()=>{
          const url=new URL(window.location.href);
          url.searchParams.delete("resume");
          window.location.replace(url);
        }}>Neue Runde starten</button>
      </section>
    </main>;
  }
  if (error) {
    return (
      <PageState
        actionLabel="Erneut versuchen"
        eyebrow="Verbindung"
        message={error}
        onAction={() => setLoadVersion((value) => value + 1)}
        title="Übung nicht verfügbar"
      />
    );
  }
  if (!assessment) {
    return (
      <PageState
        eyebrow="Übung"
        loading
        message="Fragen und dein letzter Stand werden vorbereitet."
        title="Quiz wird geladen"
      />
    );
  }
  if (isAltfragenAssessment(assessment) && !altfragenAccess) {
    return (
      <main className="shell">
        <AltfragenAccessPanel onUnlocked={() => void refreshAltfragenAccess()} />
      </main>
    );
  }

  return (
    <QuizEngine
      assessment={assessment}
      selectedIds={selectedIds}
      initialMode={mode}
      limit={limit}
      quick={quick}
      resume={resume}
    />
  );
}
