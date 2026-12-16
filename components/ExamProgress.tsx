"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { examFocus, type ExamFocus } from "@/lib/examFocus";
import { examInsights, READINESS_POINTS, READINESS_SAMPLE, READINESS_WEIGHTS } from "@/lib/examInsights";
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

export function sourceLabels(data:Insights) {
  return {past:data.self.total ? "Altprüfungsfragen" : "Altfragen",
    practice:data.self.total ? "Selbsttestfragen" : "Übungsfragen"};
}

export function readinessTitle(data:Insights) {
  const labels=sourceLabels(data);
  return data.split ? "Gesamt-Readiness" : data.past.total ? labels.past : labels.practice;
}

export function readinessStatus(data:Insights) {
  if (!data.totals.seen) return "Startwert · Noch keine Antworten";
  if (data.split && !data.past.seen) return `Noch keine ${sourceLabels(data).past} beantwortet`;
  if (data.split && !data.sources.practice.seen) return `Noch keine ${sourceLabels(data).practice} beantwortet`;
  return data.early ? "Erste Einschätzung" : "Aktueller Lernstand";
}

export function ExamScore({data}:{data:Insights}) {
  const score=data.index;
  return <div className={styles.score} role="img"
    aria-label={`${data.split ? "Gesamt-Readiness" : "Readiness"} ${score} von 100${data.totals.seen ? "" : " · Startwert"}`}>
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="35" fill="none" stroke="var(--atlas-hairline)" strokeWidth="5"/>
      <circle cx="40" cy="40" r="35" fill="none" stroke="var(--atlas-blue)" strokeWidth="5"
        strokeLinecap="round" pathLength="100" transform="rotate(-90 40 40)"
        strokeDasharray={`${score} 100`} />
    </svg>
    <strong>{score}</strong>
    <small>von 100</small>
  </div>;
}

export function ReadinessSources({data}:{data:Insights}) {
  if (!data.split) return null;
  const labels=sourceLabels(data);
  return <dl className={styles.sources} aria-label="Readiness nach Fragenart">
    {(["past","practice"] as const).map(key=>{
      const source=data.sources[key];
      return <div key={key}>
        <dt>{labels[key]} <span>{READINESS_WEIGHTS[key]} % Gewicht</span></dt>
        <dd><span className={styles.track} aria-hidden="true"><i style={{width:source.index+"%"}}/></span>
          <b>{!source.seen && <small>Startwert </small>}{source.index}<small>/100</small></b></dd>
      </div>;
    })}
  </dl>;
}

const formatPoints=new Intl.NumberFormat("de-CH",{maximumFractionDigits:1});

export function ReadinessGuide({data,split=data?.split}:{data?:Insights;split?:boolean}) {
  const labels=data ? sourceLabels(data) : {past:"Altfragen",practice:"Übungsfragen"};
  const showPoints=data && data.totals.seen>0;
  return <details className={styles.guide}>
    <summary>Wie entsteht die Readiness?</summary>
    <p>Die Skala reicht von 1 bis 100. Je höher der Wert, desto besser sitzt der Stoff. Die Readiness ist keine Bestehenswahrscheinlichkeit.</p>
    {split && <p>{labels.past} zählen {READINESS_WEIGHTS.past} %, {labels.practice} {READINESS_WEIGHTS.practice} %. Eine verfügbare Fragenart trägt erst Punkte bei, wenn du sie übst.</p>}
    <dl>
      {([["solid","Anteil gefestigter Fragen"],["recent","Trefferquote der letzten bis zu 100 Antworten"],["first","Trefferquote beim ersten Versuch"]] as const).map(([key,label])=>
        <div key={key}>
          <dt><b>{READINESS_POINTS[key]} %</b>{label}</dt>
          {showPoints && <dd>{formatPoints.format(data.points[key])} Pkt.</dd>}
        </div>)}
    </dl>
    <p>Du startest bei 1. Die Trefferquoten zählen mit jeder weiteren Frage mehr, bis du je Fragenart {READINESS_SAMPLE} verschiedene Fragen beantwortet hast. Bei kleineren Katalogen reichen alle vorhandenen Fragen.</p>
    <p>ATLAS berücksichtigt vollständige Antworten aus abgeschlossenen Runden. Teilpunkte zählen hier als Fehler.</p>
    <p>Eine Frage gilt als gefestigt, wenn du sie mit mindestens einem Tag Abstand zweimal richtig beantwortet hast, ohne zu raten oder sie als unsicher zu markieren. Sobald sie wieder fällig ist, zählt sie vorübergehend nicht mehr als gefestigt.</p>
    {showPoints && <p>ATLAS rundet den Gesamtwert erst am Schluss. Der kleinste angezeigte Wert ist 1.</p>}
  </details>;
}

export function ExamCounts({data}:{data:Insights}) {
  return <dl className={styles.counts}>
    <div><dt>Fällig</dt><dd>{data.totals.due}</dd></div>
    <div><dt>Unsicher</dt><dd>{data.totals.weak}</dd></div>
    <div><dt>Gefestigt</dt><dd>{data.totals.solid}</dd></div>
  </dl>;
}

type Supplement = { access: boolean; extra: AssessmentSummary[]; error?: boolean };

function BlockHint({focus,exam}:{focus:ExamFocus;exam:string}) {
  return <Link href={focus.href} className={styles.blockHint}>
    <div><strong>{exam} · Block {focus.block.slice(-1)} wiederholen</strong>
      <span>Bei {focus.missed} von {focus.total} Fragen war deine letzte Antwort falsch. Gezählt werden die letzten 30 Tage.</span>
    </div>
    <b>{focus.practice ? "Block trainieren" : "Altfragen üben"} <AtlasIcon name="arrowRight" size={15}/></b>
  </Link>;
}

function ExamCards({term, now, learning, hintsOnly=false}: {hintsOnly?:boolean; term: ExamTerm; now: number; learning: MobileLearningData}) {
  const { settings } = useUserStudyContext();
  // Keep the per-exam counts visible while the available sources are resolved.
  const { allAssessments, progress, error, loading } = learning;
  const [supplement, setSupplement] = useState<Supplement | null>(null);
  const family = term.year === "year1" ? "year1" : term.year === "year4" ? "ekp" : term.year === "year2" && term.semester === "hs" ? "mc1" : undefined;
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
    exam, data:examInsights(catalogs,progress,term.year,exam,now),
    focus:(!loading && !error && supplement && !supplement.error)
      ? examFocus(catalogs,progress,term.year,exam,now) : null
  })),[term,settings,catalogs,progress,now,loading,error,supplement]);

  if (hintsOnly) return <>{rows.map(({exam,focus})=>focus &&
    <BlockHint key={exam} exam={examLabel(exam)} focus={focus}/>)}</>;
  if (loading && (!allAssessments.length || term.year === "year4")) return <p role="status" className={styles.quiet}>Prüfungsfortschritt laden …</p>;
  return <>
    {error && <p role="alert">{error}</p>}
    {supplement?.error && <p className={styles.quiet}>Altfragen konnten nicht aktualisiert werden.</p>}
    <div className={styles.comparison}>
      {rows.map(({exam,data,focus})=>
        <div key={exam}>
        <Link className={styles.examRow} href={`/progress/exams?term=${term.id}&exam=${exam}`}>
          {data.totals.total>0 && (supplement ? <ExamScore data={data} /> :
            <div className={styles.scoreLoading} aria-hidden="true"/>)}
          <div className={styles.rowCopy}>
            <strong>{examLabel(exam)}</strong>
            <span>{!data.totals.total ? "Noch keine verfügbaren Fragen"
              : !supplement ? "Readiness wird berechnet …"
              : data.split ? "Gesamt-Readiness" : `Nur ${readinessTitle(data)}`}</span>
            {supplement && data.totals.total>0 && data.early && <span>{readinessStatus(data)}</span>}
          </div>
          <ReadinessSources data={data}/>
          {!!data.totals.total && <ExamCounts data={data}/>}
          <AtlasIcon name="chevronRight" size={18}/>
        </Link>
        {focus && <BlockHint exam={examLabel(exam)} focus={focus}/>}
        </div>)}
    </div>
    {supplement && rows.some(row=>row.data.totals.total>0) &&
      <ReadinessGuide split={rows.some(row=>row.data.split)} data={rows.length===1 ? rows[0].data : undefined}/>}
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
    {!showExams && home && hydrated && term && term.exams.length>0 &&
      <ExamCards key={term.id} term={term} learning={learning} now={now} hintsOnly/>}
    <footer>
      <Link href="/progress/journal"><AtlasIcon name="book" size={17}/> Fehlerjournal</Link>
      {home ? <Link href="/progress">Lernfortschritt <AtlasIcon name="arrowRight" size={16}/></Link> :
        showExams && <span>{wrongCount} offene Fehler · {markedCount} markiert in Übungen</span>}
    </footer>
  </section>;
}
