"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { examFocus, type ExamFocus } from "@/lib/examFocus";
import { examInsights, READINESS_POINTS, READINESS_SAMPLE, READINESS_WEIGHTS, type ReadinessComponent } from "@/lib/examInsights";
import { learningPhase, profileExams, profileTerm, type ExamTerm } from "@/lib/examSemester";
import { examLabel } from "@/lib/studyProgram";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT } from "@/lib/altfragenAccess";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { examFamily, readinessCatalogs, readinessSupplement, type Supplement } from "@/lib/readinessCatalog";
import type { ReadinessOverview } from "@/lib/readinessPreview";
import { ReadinessRing } from "./ReadinessRing";
import { useReadinessPreview } from "./useReadinessPreview";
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

export function sourceLabels(data:ReadinessOverview) {
  return {past:data.self.total ? "Altprüfungsfragen" : "Altfragen",
    practice:data.self.total ? "Selbsttestfragen" : "Übungsfragen"};
}

export function readinessTitle(data:ReadinessOverview) {
  const labels=sourceLabels(data);
  return data.split ? "Gesamt-Readiness" : data.sources.past.total ? labels.past : labels.practice;
}

export function readinessStatus(data:Insights) {
  if (!data.totals.seen) return "Startwert · Noch keine Antworten";
  if (data.split && !data.past.seen) return `Noch keine ${sourceLabels(data).past} beantwortet`;
  if (data.split && !data.sources.practice.seen) return `Noch keine ${sourceLabels(data).practice} beantwortet`;
  return data.early ? "Erste Einschätzung" : "Aktueller Lernstand";
}

export function ExamScore({data,entryKey,detail=false}:{data:ReadinessOverview;entryKey?:string;detail?:boolean}) {
  return <ReadinessRing score={data.index} entryKey={entryKey} size={detail ? "detail" : "small"}
    label={`${data.split ? "Gesamt-Readiness" : "Readiness"} ${data.index} von 100${data.totals.seen ? "" : " · Startwert"}`}/>;
}

export function ReadinessSources({data}:{data:ReadinessOverview}) {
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
const pointLabels:Record<ReadinessComponent,string> = {
  coverage:"Abdeckung",
  latest:"Letzte Versuche",
  first:"Erstversuche"
};
const pointTypes=Object.keys(pointLabels) as ReadinessComponent[];

export function ReadinessBreakdown({data}:{data:Pick<ReadinessOverview,"points">}) {
  return <dl className={styles.breakdown} aria-label="Beiträge zum Readiness-Score in Punkten">
    {pointTypes.map(key=>{
      const value=data.points[key];
      const maximum=READINESS_POINTS[key];
      return <div key={key} data-part={key}>
        <dt>{pointLabels[key]}</dt>
        <dd>
          <span><b>{formatPoints.format(value)}</b><small> / {maximum} Pkt.</small></span>
          <span className={styles.pointTrack} aria-hidden="true"><i style={{width:`${value/maximum*100}%`}}/></span>
        </dd>
      </div>;
    })}
  </dl>;
}

export function ReadinessGuide({data,split=data?.split}:{data?:ReadinessOverview;split?:boolean}) {
  const labels=data ? sourceLabels(data) : {past:"Altfragen",practice:"Übungsfragen"};
  return <details className={styles.guide}>
    <summary>Wie entsteht die Readiness?</summary>
    {split && <p>{labels.past} zählen {READINESS_WEIGHTS.past} %, {labels.practice} {READINESS_WEIGHTS.practice} %. Ist nur eine Fragenart verfügbar, zählt sie zu 100 %.</p>}
    <dl>
      <div><dt><b>{READINESS_POINTS.coverage} Pkt.</b>Abdeckung</dt><dd>Anteil bearbeiteter Fragen</dd></div>
      <div><dt><b>{READINESS_POINTS.latest} Pkt.</b>Letzte Versuche</dt><dd>Trefferquote der letzten Antwort je Frage</dd></div>
      <div><dt><b>{READINESS_POINTS.first} Pkt.</b>Erstversuche</dt><dd>Trefferquote der ersten Antwort je Frage</dd></div>
    </dl>
    <p>Die Trefferquoten erhalten ihr volles Gewicht ab {READINESS_SAMPLE} verschiedenen beantworteten Fragen je Fragenart. Enthält eine Fragenart weniger Fragen, reichen alle verfügbaren Fragen.</p>
    <p>ATLAS zählt vollständige Antworten aus abgeschlossenen Runden. Für die Trefferquoten zählt eine Frage als richtig, wenn du die volle Punktzahl erzielt hast.</p>
    <p>ATLAS rundet den Gesamtwert nach dem Addieren. Der Startwert ist 1.</p>
  </details>;
}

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
  const { allAssessments, progress, owner, error, loading, catalogsPending, ekpFailed } = learning;
  const [supplement, setSupplement] = useState<Supplement | null>(null);
  const family=examFamily(term);
  useEffect(() => {
    let version = 0;
    async function refresh() {
      const current = ++version;
      const owner = getStoredSession()?.user.id || "";
      setSupplement(null);
      try {
        const result=await readinessSupplement(family);
        if (version === current && owner === (getStoredSession()?.user.id || "")) setSupplement(result);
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
  const catalogs=useMemo(()=>readinessCatalogs(allAssessments,supplement),[allAssessments,supplement]);
  const failed=!!(error || supplement?.error || ekpFailed);
  const pending=loading || catalogsPending || !supplement || failed;
  const rows = useMemo(()=>profileExams(term,settings).map(exam=>({
    exam, data:examInsights(catalogs,progress,term.year,exam),
    focus:!pending
      ? examFocus(catalogs,progress,term.year,exam,now) : null
  })),[term,settings,catalogs,progress,now,pending]);

  if (hintsOnly) return <>{rows.map(({exam,focus})=>focus &&
    <BlockHint key={exam} exam={examLabel(exam)} focus={focus}/>)}</>;
  return <>
    {error && <p role="alert">{error}</p>}
    {supplement?.error && <p className={styles.quiet}>Altfragen konnten nicht aktualisiert werden.</p>}
    {ekpFailed && <p className={styles.quiet}>Selbsttestfragen konnten nicht aktualisiert werden.</p>}
    <div className={styles.comparison}>
      {rows.map(({exam,data,focus})=>
        <div key={exam}>
          <ExamRow {...{owner,term,exam,data,pending,failed}}/>
          {focus && <BlockHint exam={examLabel(exam)} focus={focus}/>}
        </div>)}
    </div>
    {!pending && rows.some(row=>row.data.totals.total>0) &&
      <ReadinessGuide split={rows.some(row=>row.data.split)} data={rows.length===1 ? rows[0].data : undefined}/>}
  </>;
}

function ExamRow({owner,term,exam,data,pending,failed}:{
  owner:string;term:ExamTerm;exam:ExamTerm["exams"][number];data:Insights;pending:boolean;failed:boolean;
}) {
  const scope=term.id+":"+exam;
  const cached=useReadinessPreview(owner,scope,data,pending);
  const visible=pending ? cached : data;
  return <Link className={styles.examRow} href={`/progress/exams?term=${term.id}&exam=${exam}`}>
    {visible?.totals.total ? <ExamScore entryKey={scope} data={visible}/> :
      pending && <div className={styles.scoreLoading} aria-hidden="true"/>}
    <div className={styles.rowCopy}>
      <strong>{examLabel(exam)}</strong>
      <span>{cached ? failed ? "Letzter Stand" : "Letzter Stand · Aktualisiere …"
        : failed ? "Readiness nicht verfügbar" : pending ? "Readiness wird berechnet …"
        : !data.totals.total ? "Noch keine verfügbaren Fragen"
        : data.split ? "Gesamt-Readiness" : `Nur ${readinessTitle(data)}`}</span>
      {!pending && data.totals.total>0 && data.early && <span>{readinessStatus(data)}</span>}
    </div>
    {visible && <ReadinessSources data={visible}/>}
    {!!visible?.totals.total && <ReadinessBreakdown data={visible}/>}
    <AtlasIcon name="chevronRight" size={18}/>
  </Link>;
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
