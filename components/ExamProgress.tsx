"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { examInsights } from "@/lib/examInsights";
import { learningPhase, profileExams, profileTerm, type ExamTerm } from "@/lib/examSemester";
import { examLabel } from "@/lib/studyProgram";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT, canAccessAltfragen } from "@/lib/altfragenAccess";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { loadProtectedAltfragenSummaries } from "@/lib/assessmentClient";
import { isAltfragenValue, isThreeDContent } from "@/lib/studyProgram";
import type { AssessmentSummary } from "@/lib/types";
import type { MobileLearningData } from "./mobile/useMobileLearningData";
import { AtlasIcon } from "./AtlasIcon";
import styles from "./ExamProgress.module.css";

type Insights = ReturnType<typeof examInsights>;

export function useExamClock() {
  const [time,setTime] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setTime(Date.now());
    const timer = window.setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[]);
  return time;
}

export function ExamScore({data}:{data:Insights}) {
  const score = data.index;
  const initial = Math.min(data.first.known,data.last.known,20);
  return <div className={styles.score} role="img" aria-label={score===null
    ? `${initial} von 20 Fragen für den ersten Lernindikator` : `Lernindikator ${score} von 100`}>
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="35" fill="none" stroke="var(--atlas-hairline)" strokeWidth="5"/>
      <circle cx="40" cy="40" r="35" fill="none" stroke="var(--atlas-blue)" strokeWidth="5"
        strokeLinecap={(score ?? initial) > 0 ? "round" : "butt"} pathLength="100" transform="rotate(-90 40 40)"
        strokeDasharray={`${score ?? initial*5} 100`} />
    </svg>
    <strong>{score ?? initial}</strong>
    <small>von {score===null ? 20 : 100}</small>
  </div>;
}

export function ExamCounts({data}:{data:Insights}) {
  return <dl className={styles.counts}>
    <div><dt>Fällig</dt><dd>{data.totals.due}</dd></div>
    <div><dt>Unsicher</dt><dd>{data.totals.weak}</dd></div>
    <div><dt>Gefestigt</dt><dd>{data.totals.solid}</dd></div>
  </dl>;
}

type Supplement = { access: boolean; extra: AssessmentSummary[]; error?: boolean };

function ExamCards({term, now, learning}: {term: ExamTerm; now: number; learning: MobileLearningData}) {
  const { settings } = useUserStudyContext();
  // Never hold the exercise indicator behind unrelated protected catalogues.
  const { allAssessments, progress, error, loading } = learning;
  const [supplement, setSupplement] = useState<Supplement | null>(null);
  const family = term.year === "year4" ? "ekp" : term.year === "year2" && term.semester === "hs" ? "mc1" : undefined;
  useEffect(() => {
    let version = 0;
    async function refresh() {
      const current = ++version;
      const owner = getStoredSession()?.user.id || "";
      setSupplement(null);
      try {
        const access = await canAccessAltfragen();
        if (version !== current) return;
        const additions = access && family ? await loadProtectedAltfragenSummaries(family) : [];
        if (version === current && owner === (getStoredSession()?.user.id || "")) {
          setSupplement({access, extra: additions.flatMap(row => row.assessment ? [row.assessment] : [])});
        }
      } catch {
        if (version === current) setSupplement({access: false, extra: [], error: true});
      }
    }
    void refresh();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, refresh);
    return () => {
      version++;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, refresh);
    };
  }, [family]);
  const catalogs = useMemo(() => {
    const unique = new Map<string, AssessmentSummary>();
    for (const row of [...allAssessments, ...(supplement?.extra || [])]) {
      if (row.active !== false && !isThreeDContent(row) && (supplement?.access || !isAltfragenValue(row.block))) {
        unique.set(row.id, row);
      }
    }
    return Array.from(unique.values());
  }, [allAssessments, supplement]);
  const rows = useMemo(()=>profileExams(term,settings).map(exam=>({
    exam, data:examInsights(catalogs,progress,term.year,exam,now)
  })),[term,settings,catalogs,progress,now]);

  if ((loading && !allAssessments.length && term.year !== "year4") || (!supplement && term.year === "year4")) return <p role="status" className={styles.quiet}>Prüfungsfortschritt laden …</p>;
  return <>
    {error && <p role="alert">{error}</p>}
    {supplement?.error && <p className={styles.quiet}>Altfragen konnten nicht aktualisiert werden.</p>}
    <div className={styles.comparison}>
      {rows.map(({exam,data})=>
        <Link className={styles.examRow} key={exam} href={`/progress/exams?term=${term.id}&exam=${exam}`}>
          {data.totals.total>0 && <ExamScore data={data} />}
          <div className={styles.rowCopy}>
            <strong>{examLabel(exam)}</strong>
            <span>{!data.totals.total ? "Noch keine verfügbaren Fragen" : !supplement || supplement.error ? "Nur Übungsfragen" :
              data.index===null ? "Bis zum ersten Lernindikator" : "Lernindikator"}</span>
          </div>
          {!!data.totals.total && <ExamCounts data={data}/>}
          <AtlasIcon name="chevronRight" size={18}/>
        </Link>)}
    </div>
  </>;
}

type Props = { learning: MobileLearningData; home?: boolean; wrongCount:number; markedCount:number; active:number };

export function ProgressFocus({learning,home=false,wrongCount,markedCount,active}:Props) {
  const {settings,hydrated} = useUserStudyContext();
  const now = useExamClock();
  const term = profileTerm(settings);
  const inPhase = !!learningPhase(now);
  const showExams = inPhase && term && term.exams.length>0;
  const href = "/progress/exams";
  return <section className={styles.focus} aria-label="Lernstand">
    <header>
      <div>
        {showExams && <small>{term.label}</small>}
        <h2>{showExams ? "Prüfungsfortschritt" : home ? "Lernfortschritt" : "Übungen"}</h2>
      </div>
      <Link href={href}>{!term ? "Semester wählen" : showExams ? "Details" : "Prüfungsübersicht"} <AtlasIcon name="chevronRight" size={15}/></Link>
    </header>
    {hydrated && inPhase && !term && <p className={styles.quiet}>Wähle dein Semester, um hier deinen Prüfungsfortschritt zu sehen.</p>}
    {showExams ? <ExamCards key={term.id} learning={learning} term={term} now={now}/> :
      <dl className={styles.practice}>
        <div><dt>Offene Fehler</dt><dd>{wrongCount}</dd></div>
        <div><dt>Markiert</dt><dd>{markedCount}</dd></div>
        <div><dt>Begonnen</dt><dd>{active}</dd></div>
      </dl>}
    <footer>
      <Link href="/progress/journal"><AtlasIcon name="book" size={17}/> Fehlerjournal</Link>
      {home ? <Link href="/progress">Lernfortschritt <AtlasIcon name="arrowRight" size={16}/></Link> :
        showExams && <span>{wrongCount} offene Fehler · {markedCount} markiert in Übungen</span>}
    </footer>
  </section>;
}
