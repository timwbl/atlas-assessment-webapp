"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { loadAssessmentSummaries } from "@/lib/assessmentClient";
import { validateAssessment } from "@/lib/assessmentValidator";
import { examTerms } from "@/lib/examSemester";
import { catalogInsights } from "@/lib/examInsights";
import { currentPlan } from "@/lib/plusClient";
import {
  estimatedMinutes, matchesScope, practiceDepth, practiceDepths, practiceHref, practiceScope, practiceSelection, practiceTitle,
  type PracticeScope
} from "@/lib/practicePool";
import { getAllProgress, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
import { AUTH_SESSION_CHANGED_EVENT, ensureSession, getStoredSession } from "@/lib/supabaseClient";
import { STUDY_PROGRAM_CONFIG } from "@/lib/studyProgram";
import type { Assessment, AssessmentProgress, AssessmentSummary, QuickTrainingType, QuizMode } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { ReadinessSummary } from "./BlockReadinessCard";
import { useExamClock } from "./ExamProgress";
import { QuizEngine } from "./QuizEngine";
import { TrainingChoices } from "./TrainingChoices";
import { PageState } from "./ui/PageState";
import styles from "./Practice.module.css";

type Props = {scope:PracticeScope; quick:QuickTrainingType; mode:QuizMode; limit:number; resume:boolean};
type Loaded = {catalogs:AssessmentSummary[]; round?:Assessment; quick:QuickTrainingType; size:number; resume:boolean};

function FinalReadiness({catalogs,title}:{catalogs:AssessmentSummary[];title:string}) {
  const now=useExamClock();
  const [progress,setProgress]=useState(getAllProgress);
  useEffect(()=>{
    const update=()=>setProgress({...getAllProgress()});
    window.addEventListener(PROGRESS_CHANGED_EVENT,update);
    return ()=>window.removeEventListener(PROGRESS_CHANGED_EVENT,update);
  },[]);
  const data=useMemo(()=>catalogInsights(catalogs,progress,now),[catalogs,progress,now]);
  return <div className={styles.panel}><ReadinessSummary data={data} title={title}/></div>;
}

export function FastQuizClient({scope:{id},quick,mode,limit,resume}:Props) {
  const scope=useMemo(()=>practiceScope(id)!,[id]);
  const [loaded,setLoaded]=useState<Loaded>();
  const [error,setError]=useState("");
  const [depth,setDepth]=useState(practiceDepth(limit).size);
  const [progress,setProgress]=useState<Record<string,AssessmentProgress>>({});
  const [generation,setGeneration]=useState(0);
  const [retry,setRetry]=useState(0);
  const [again,setAgain]=useState<{kind:QuickTrainingType;size:number}>();
  const now=useExamClock();
  const heading=practiceTitle(scope);
  const term=examTerms.find(t=>t.year===scope.year && t.exams.includes(scope.exam));
  const examHref=`/progress/exams?term=${term?.id}&exam=${scope.exam}`;
  const base=practiceHref(scope.id);

  useEffect(()=>{
    const abort=new AbortController();
    const owner=getStoredSession()?.user.id;
    const changed=()=>{
      if (getStoredSession()?.user.id!==owner) {
        abort.abort();
        setLoaded(undefined);
        setAgain(undefined);
        setGeneration(n=>n+1);
      }
    };
    const update=()=>setProgress({...getAllProgress()});
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,changed);
    setError("");setLoaded(undefined);
    async function prepare() {
      if (currentPlan().mode==="free") throw new Error("Für das Kurztraining brauchst du ATLAS+.");
      const list=await loadAssessmentSummaries();
      if (abort.signal.aborted) return;
      const catalogs=list.flatMap(({assessment:a})=>a && matchesScope(a,scope) ? [a] : []);
      const all=getAllProgress();
      if (!catalogs.length) throw new Error("Für diesen Bereich sind noch keine Übungsfragen verfügbar.");
      const saved=resume && !again ? all[scope.id]?.activeSession : undefined;
      const size=practiceDepth(again?.size || saved?.randomLimit || (saved?.fastQuizMode==="readiness" ? 35
        : saved?.fastQuizMode==="pulse" ? 15 : limit)).size;
      const kind=again?.kind || saved?.quickType || quick || "adaptive";
      const ready={catalogs,quick:kind,size,resume:!!saved};
      if (!saved && !again && !quick) {
        window.addEventListener(PROGRESS_CHANGED_EVENT,update);
        update();
        setLoaded(ready);
        return;
      }
      const ids=saved?.questionOrder || practiceSelection(scope,catalogs,all,kind,size);
      if (!ids.length) throw new Error("Für diese Auswahl gibt es aktuell keine weiteren Fragen.");
      const session=currentPlan().mode==="plus" ? await ensureSession() : getStoredSession();
      if (abort.signal.aborted) return;
      const response=await fetch(`/api/assessments/${encodeURIComponent(scope.id)}`,{
        method:"POST", cache:"no-store", signal:abort.signal,
        headers:{"Content-Type":"application/json",...(session ? {Authorization:"Bearer "+session.access_token} : {})},
        body:JSON.stringify(ids)
      });
      if (response.status===409) throw new Error("Eine Frage ist nicht mehr verfügbar. Wähle eine neue Runde.");
      if (!response.ok) throw new Error("Die Fragen konnten nicht geladen werden. Bitte versuche es erneut.");
      const parsed=validateAssessment((await response.json()).assessment);
      if (!parsed.ok || parsed.value.id!==scope.id || ids.length!==parsed.value.questions.length ||
          parsed.value.questions.some((q,i)=>q.id!==ids[i] || !q.sourceQuestionId || !q.sourceAssessmentId))
        throw new Error("Die Runde ist unvollständig. Dein bisheriger Stand bleibt erhalten.");
      if (!abort.signal.aborted && owner===getStoredSession()?.user.id) setLoaded({...ready,round:parsed.value});
    }
    void prepare().catch(e=>{
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Der Katalog konnte nicht geladen werden.");
    });
    return ()=>{
      abort.abort();
      window.removeEventListener(PROGRESS_CHANGED_EVENT,update);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,changed);
    };
  },[scope,quick,limit,resume,again,generation,retry]);

  const data=useMemo(()=>loaded && !loaded.round ? catalogInsights(loaded.catalogs,progress,now) : null,[loaded,progress,now]);
  if (error) return <main className="shell atlas-subpage-shell">
    <section className={styles.panel} role="alert"><h1>{heading}</h1><p>{error}</p>
      <div className={styles.links}><Link className="learn-link" href={quick || resume ? base : "/assessments"}>Zurück</Link>
        <button className="btn-secondary" type="button" onClick={()=>setRetry(n=>n+1)}>Erneut versuchen</button></div>
    </section></main>;
  if (loaded?.round) return <QuizEngine assessment={loaded.round} initialMode={mode} limit={loaded.size}
    resume={loaded.resume} quick={loaded.quick} onNewPractice={()=>setAgain({kind:loaded.quick,size:loaded.size})}
    practiceSummary={<FinalReadiness catalogs={loaded.catalogs} title={`${heading} · Readiness der Übungsfragen`}/>}/>;
  if (!loaded || !data) return <PageState loading title="Kurztraining" message="Deine Fragen werden vorbereitet."/>;

  const total=data.totals.total;
  return <main className={`shell atlas-subpage-shell ${styles.page}`}>
    <div className={styles.links}>
      <Link className="learn-link" href={scope.block ? "/assessments" : examHref}>
        <AtlasIcon name="chevronLeft" size={16}/>{scope.block ? "Übungen" : "Prüfungsübersicht"}
      </Link>
      {scope.block && <Link href={examHref} className="learn-link">Gesamte Prüfung · {scope.exam}<AtlasIcon name="chevronRight" size={16}/></Link>}
    </div>
    <header><div className="eyebrow">{STUDY_PROGRAM_CONFIG[scope.year].label} · {scope.block ? scope.exam : "Alle Blöcke"}</div>
      <h1>{heading} · Kurztraining</h1></header>
    <section className={styles.panel}>
      <ReadinessSummary data={data} title="Readiness der Übungsfragen"/>
      <details className={styles.help}><summary>Wie entsteht der Wert?</summary>
        <p>Gefestigte Fragen zählen 50 %, die letzten bis zu 100 Antworten 30 % und die Erstversuche 20 %. Der Wert erscheint ab 20 belegten Erstversuchen und 20 gespeicherten Antworten. Er ist keine Bestehensprognose. Freigeschaltete Altfragen zählen zusätzlich in der Prüfungsübersicht.</p>
      </details>
    </section>
    <section className={styles.panel}>
      <h2>Prüftiefe</h2>
      <div className={styles.depth} role="group" aria-label="Prüftiefe">
        {practiceDepths.map(d=>{
          const n=Math.min(d.size,total);
          return <button type="button" key={d.size} onClick={()=>setDepth(d.size)} aria-pressed={depth===d.size}>
            <strong>{d.label}</strong><span>{n} {n===1?"Frage":"Fragen"}</span><span>ca. {estimatedMinutes(d.size,n)} Min.</span>
          </button>;
        })}
      </div>
      <p className={styles.hint}>{depth===35 ? "Prüfungsmodus mit Feedback am Schluss." : "Training mit direktem Feedback."} Du kannst den Modus wechseln. Es gibt kein Zeitlimit.</p>
      <TrainingChoices id={scope.id} depth={depth} sources={loaded.catalogs} progress={progress} title={heading}/>
    </section>
  </main>;
}
