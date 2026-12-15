"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { useLearningCatalog } from "./useLearningCatalog";
import { altfragenExams, type AltfragenExamId } from "@/lib/altfragenCatalog";
import { examInsights } from "@/lib/examInsights";
import { stages } from "@/lib/training";
import { examLabel, selectedExamIds, STUDY_YEARS, type StudyYear } from "@/lib/studyProgram";

function Metric({label,n,d}:{label:string;n:number;d:number}) {
  return <div><small>{label}</small><strong>{d ? `${Math.round(n/d*100)} %` : "–"}</strong>
    <small>{d ? `${n} von ${d}` : "Noch keine Daten"}</small></div>;
}
export function ExamDashboard() {
  const {settings}=useUserStudyContext();
  const {catalogs,progress,loading,error}=useLearningCatalog();
  const [chosen,setChosen]=useState<StudyYear>();
  const [selection,setSelection]=useState<AltfragenExamId>();
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const refresh=()=>setNow(Date.now());
    const timer=window.setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[]);
  const year=chosen || settings.studyYear || "year1";
  const exams=altfragenExams(year);
  const preferred=selection || (year===settings.studyYear ? selectedExamIds(settings)[0] : undefined);
  const exam=preferred && exams.includes(preferred) ? preferred : exams[0];
  const data=useMemo(()=>exam ? examInsights(catalogs,progress,year,exam,now):null,[catalogs,progress,year,exam,now]);
  const today=data?.today;
  const resume=today && progress[today.id]?.activeSession;
  return <main id="top" className="shell atlas-subpage-shell learning-page">
    <Link className="learn-link" href="/progress">‹ Lernfortschritt</Link>
    <h1>Prüfungsübersicht</h1>
    <div className="exam-selection">
      <label>Studienjahr<select aria-label="Studienjahr" value={year} onChange={event=>{setChosen(event.target.value as StudyYear);setSelection(undefined);}}>
        {STUDY_YEARS.map(y=><option key={y.id} value={y.id}>{y.label}</option>)}
      </select></label>
      <label>Prüfung<select aria-label="Prüfung" value={exam || ""} disabled={!exam} onChange={event=>setSelection(event.target.value as AltfragenExamId)}>
        {exams.length ? exams.map(id=><option key={id} value={id}>{examLabel(id)}</option>) : <option value="">Inhalte folgen</option>}
      </select></label>
    </div>
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Prüfungsstand laden …</p> : !data || !data.totals.total ?
      <section className="card p-5"><h2>{year==="year3" ? "Inhalte folgen" : "Noch keine verfügbaren Fragen"}</h2>
        <p>Hier erscheinen deine Ergebnisse, sobald Kataloge für diese Auswahl verfügbar sind.</p>
        {exam && <Link className="learn-link" href={`/altfragen?year=${year}&exam=${exam}`}>Altfragen öffnen →</Link>}
      </section> : <>
      {today && <section className="card exam-today">
        <div><small>Heute üben · {examLabel(exam)}</small><h2>{today.title}</h2>
          <p>{today.counts.weak} unsicher · {today.counts.due} wieder fällig · {today.counts.total-today.counts.seen} ungesehen</p></div>
        <Link className="btn-primary" prefetch={false} href={`/quiz/${encodeURIComponent(today.id)}?${resume?"resume=1":"mode=training&quick=adaptive&limit=20"}`}>
          {resume ? "Runde fortsetzen" : `${Math.min(20,today.counts.total)} Fragen üben`}</Link>
      </section>}
      <section className="card p-5">
        <h2>Prüfungsreife · {examLabel(exam)}</h2>
        <div className="exam-metrics">
          <div><small>Lernindikator</small><strong>{data.index===null ? "–" : `${data.index}/100`}</strong>
            <small>{data.index===null ? "Ab 20 auswertbaren Fragen" : "Keine Bestehensprognose"}</small></div>
          <Metric label="Gefestigt" n={data.totals.solid} d={data.totals.total}/>
          <Metric label="Erstversuche richtig" n={data.first.correct} d={data.first.known}/>
          <Metric label={data.last.known===1?"Letzte Antwort richtig":`Letzte ${data.last.known||100} Antworten richtig`} n={data.last.correct} d={data.last.known}/>
        </div>
        <details className="learn-choices"><summary>Wie entsteht der Lernindikator?</summary>
          <p className="mt-3">50 % gefestigte Fragen im verfügbaren Pool, 30 % Trefferquote der letzten maximal 100 Antworten und 20 % Trefferquote bei belegten Erstversuchen. Er erscheint ab 20 belegten Erstversuchen und 20 gespeicherten Antworten.</p>
          <p className="mt-2">Es zählen vollständig beantwortete Fragen aus abgeschlossenen Runden. Teilpunkte gelten hier als Fehler. Wiederholungen zählen nur in der aktuellen Trefferquote erneut. Für ältere Übungen kann der Verlauf lückenhaft sein. Der Wert beschreibt deinen Lernstand in ATLAS und sagt keine Prüfungsnote voraus.</p>
        </details>
      </section>
      <section className="card p-5">
        <h2>Abdeckung</h2>
        <div className="exam-metrics">
          {!!data.practice.total && <Metric label="Übungsfragen" n={data.practice.seen} d={data.practice.total} />}
          {!!data.past.total && <Metric label="Altprüfungsfragen" n={data.past.seen} d={data.past.total} />}
          {!!data.self.total && <Metric label="Selbsttestfragen" n={data.self.seen} d={data.self.total} />}
        </div>
        <div className="exam-stages">{stages.map((name,i)=><div key={name}>
          <span>{name}</span><div><i data-stage={i} style={{width:`${data.byStage[name]*100/data.totals.total}%`}}/></div><b>{data.byStage[name]}</b>
        </div>)}</div>
        <details className="learn-choices"><summary>Wann ist eine Frage gefestigt?</summary>
          <p className="mt-3">Nach zwei richtigen Antworten mit mindestens 24 Stunden Abstand. Weitere Wiederholungen folgen nach 3, 7, 14 und 30 Tagen. Eine verfrühte Wiederholung verlängert die Frist nicht. Fehler, geratene und unsichere Antworten beginnen die Reihe neu und sind direkt als Schwachstelle verfügbar.</p>
        </details>
      </section>
      <section className="card p-5"><h2>{exam==="EKP"?"Kataloge":"Blöcke und Fächer"}</h2>
        {data.groups.map(([label,c])=><div key={label} className="exam-group"><b>{label}</b>
          <span>{c.seen}/{c.total} gesehen · {c.weak} unsicher · {c.due} fällig</span>
        </div>)}
        <Link className="learn-link" href="/progress/journal">Zum Fehlerjournal →</Link>
      </section>
    </>}
  </main>;
}
