"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { isStale, loadStudyAssessment, StudyLoadError } from "@/lib/assessmentClient";
import { journalTopics } from "@/lib/journalTopics";
import { historyFromAttempt, mergeQuestionHistory } from "@/lib/progressStore";
import { getStoredSession } from "@/lib/supabaseClient";
import { stableOptionId } from "@/lib/score";
import type { Assessment, AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { useLearningCatalog } from "./useLearningCatalog";
import { EkpHistory } from "./EkpHistory";
import { QuestionExplanationPanel } from "./QuestionExplanationPanel";
import { formatBlockLabel } from "@/lib/blockLabels";
import { ChevronDown } from "lucide-react";
import { QuestionImages } from "./QuestionImages";

export function ErrorJournal() {
  const {catalogs,progress,owner,error,loading,ekpFailed,retry} = useLearningCatalog();
  const [archive,setArchive] = useState(false);
  const [selected,setSelected] = useState("");
  const groups = catalogs.map(catalog => {
    const stats = progress[catalog.id]?.questionStats;
    const ids = catalog.questionIds.filter(id => stats?.[id]?.wrong > 0 && stats[id].lastCorrect === archive)
      .sort((a,b) => (stats[b].lastAnsweredAt || "").localeCompare(stats[a].lastAnsweredAt || ""));
    return {catalog,ids};
  }).filter(group => group.ids.length);
  const total = groups.reduce((sum,group) => sum+group.ids.length,0);
  return <main id="top" className="shell atlas-subpage-shell learning-page">
    <Link prefetch={false} className="learn-link" href="/progress">‹ Lernfortschritt</Link>
    <h1>Fehlerjournal</h1>
    <p className="journal-hint">{archive
      ? "Diese Fragen hast du zuletzt richtig beantwortet."
      : "Richtig beantwortete Fragen wandern ins Archiv."}</p>
    <div className="learn-confidence"><div>{["Offen","Archiv"].map((label,i) =>
      <button key={label} aria-pressed={archive === !!i} onClick={() => {setArchive(!!i);setSelected("");}}>{label}</button>)}</div>
      <span aria-live="polite">{loading ? <Pending label="Fehler zählen" withinStatus/> : `${total} ${total===1?"Frage":"Fragen"}`}</span></div>
    {(error || ekpFailed)&&<p role="alert">{error||"Die Selbsttestfragen konnten nicht geladen werden."}{" "}
      <button type="button" className="learn-link" onClick={retry}>Erneut versuchen</button></p>}
    {!loading && !error && !ekpFailed && !total && <p className="card p-5">{archive ? "Hier findest du korrigierte Fehler." : "Keine offenen Fehler in deinen verfügbaren Katalogen."}</p>}
    {!!groups.length && <div className="journal-groups">{groups.map(({catalog,ids}) =>
      <section key={catalog.id}>
        <button className="journal-heading" aria-expanded={selected === catalog.id}
          onClick={() => setSelected(selected === catalog.id ? "" : catalog.id)}>
          <span><small>{formatBlockLabel(catalog.block)} · {catalog.lectureCode}</small>{catalog.title}</span>
          <strong>{ids.length} {ids.length===1?"Frage":"Fragen"}</strong>
          <ChevronDown size={16} aria-hidden/>
        </button>
        {selected === catalog.id && <JournalGroup key={owner+":"+catalog.id} {...{catalog,ids,owner,archive}} progress={progress[catalog.id]} />}
      </section>)}</div>}
  </main>;
}

function JournalGroup({catalog,ids,progress,owner,archive}: {archive:boolean;catalog:AssessmentSummary;ids:string[];progress:AssessmentProgress;owner:string}) {
  const [source,setSource] = useState<Assessment|null>();
  const [error,setError]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [filter,setFilter]=useState("");
  const group=useRef<HTMLDivElement>(null);
  const retry=()=>{setError("");setSource(undefined);setRefresh(n=>n+1)};
  const [limit,setLimit] = useState(10);
  const [chosen,setChosen] = useState<string[]>([]);
  const selected=chosen.filter(id=>ids.includes(id));
  useEffect(() => {
    let active=true;
    void loadStudyAssessment(catalog.id).then(value=>{
      if(active && getStoredSession()?.user.id===owner)setSource(value);
    }).catch(err=>{
      if(!active)return;
      const status=err instanceof StudyLoadError?err.status:0;
      if(status===404)return setSource(null);
      setError(status===401?"Bitte melde dich erneut an.":status===403||status===402?"Dein Zugang umfasst diese Fragen nicht.":
        "Die Fragen konnten nicht geladen werden. Prüfe die Verbindung.");
    });
    return () => { active=false; };
  },[catalog.id,owner,refresh]);
  if(error)return <p role="alert">{error} <button type="button" className="learn-link" onClick={retry}>Erneut versuchen</button></p>;
  if(!source) return source===null ? <p role="status" className="mt-3">Diese Übung ist nicht mehr verfügbar.</p> : <Pending shape="list" label="Fragen laden"/>;
  if(!source.questions.some(q=>ids.includes(q.id)))return <p role="status">Die Fragen haben sich geändert. Lade den Katalog neu.{" "}
    <button className="learn-link" type="button" onClick={()=>location.reload()}>Aktualisieren</button></p>;
  const history = mergeQuestionHistory(...progress.attempts.map(historyFromAttempt),progress.questionHistory);
  const topics=archive?[]:journalTopics(source,progress,history);
  const active=topics.find(topic=>topic.label===filter);
  const visible=active?ids.filter(id=>active.ids.includes(id)):ids;
  function chooseTopic(label:string){
    setFilter(label);
    setLimit(10);
    setChosen([]);
    requestAnimationFrame(()=>{
      const first=group.current?.querySelector<HTMLElement>(label?".journal-item":".journal-topics button");
      first?.focus({preventScroll:true});
      first?.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  const href=(items:string[])=>`/quiz/${encodeURIComponent(catalog.id)}?mode=training&quick=single&${new URLSearchParams(items.map(id=>["question",id]))}`;
  return <>
  <div ref={group}>
  {isStale(source)&&<p role="status">Gespeicherte Ausgabe. <button onClick={retry} type="button" className="learn-link">Aktualisieren</button></p>}
  {!!topics.length && <div className="journal-topics" role="group" aria-label="Offene Fragen nach Thema">
    {active ? <button type="button" onClick={()=>chooseTopic("")}>{active.label}<span>Alle Fragen anzeigen</span></button>
      : topics.map(topic=><button key={topic.label} type="button" onClick={()=>chooseTopic(topic.label)}>
          {topic.label} · {topic.count}<span>{topic.action}</span></button>)}
  </div>}
  {visible.length>1 && <div className="journal-select">
    <span>{selected.length} von maximal 20 ausgewählt</span>
    {!!selected.length && <Link className="learn-link" prefetch={false} href={href(selected)}>Auswahl üben →</Link>}
  </div>}
  {visible.slice(0,limit).map(id => {
    const question = source.questions.find(q => q.id===id);
    if(!question) return null;
    const stat = progress.questionStats[id];
    const visits=history[id];
    const previous=visits?.find(visit=>visit.status !== "correct");
    return <article key={id} className="journal-item" tabIndex={-1}>
      {active&&<p>{active.label} · Frage {source.questions.indexOf(question)+1}</p>}
      <small>{stat.wrong} von {stat.seen} {stat.seen===1 ? "Versuch" : "Versuchen"} mit Fehlern
        {previous?.confidence==="sure" && " · Zuletzt sicher falsch beantwortet"}</small>
      {visible.length>1 && <label className="journal-pick"><input type="checkbox" checked={selected.includes(id)}
        disabled={!selected.includes(id)&&selected.length>=20} onChange={event=>setChosen(event.target.checked
          ? [...selected,id] : selected.filter(other=>other!==id))} />Zur Auswahl</label>}
      <h2>{question.stem}</h2>
      <QuestionImages images={question.images} />
      {previous && <p>Letzte fehlerhafte Antwort · {question.type==="A"
        ? question.options.find(o=>stableOptionId(o)===previous.answer.selected)?.text ?? "Option nicht mehr vorhanden"
        : question.options.map(o => {
          const value = previous.answer.kprim?.[stableOptionId(o)];
          return value===undefined ? "offen" : value ? "richtig" : "falsch";
        }).join(" / ")}</p>}
      <Link className="learn-link" prefetch={false} href={href([id])}>Frage erneut üben →</Link>
      <details className="learn-choices"><summary>Lösung und Erklärung</summary>
        <ul>{question.options.map(o => <li className="my-2" key={o.id}><b>{o.correct?"Richtig":"Falsch"}</b> · {o.text}</li>)}</ul>
        <QuestionExplanationPanel question={question} answer={previous?.answer} compact />
      </details>
      <EkpHistory question={question} visits={visits} />
      {owner && <PersonalNote storageKey={JSON.stringify(["atlas-note",owner,catalog.id,id])} owner={owner} />}
    </article>;
  })}
  {selected.length>0 && <Link className="learn-link mt-4" prefetch={false} href={href(selected)}>Auswahl üben · {selected.length} →</Link>}
  {limit<visible.length && <button className="learn-link" onClick={()=>setLimit(limit+10)}>Weitere Fragen zeigen</button>}</div></>;
}

function PersonalNote({storageKey,owner}:{storageKey:string;owner:string}) {
  const [saved,setSaved]=useState(true);
  const [value,setValue]=useState(()=>{try{return localStorage.getItem(storageKey)||"";}catch{return "";}});
  return <details className="learn-choices"><summary>{value?"Meine Notiz":"Notiz hinzufügen"} · nur auf diesem Gerät</summary>
    <textarea aria-label="Persönliche Notiz" maxLength={2000} rows={3} value={value} onChange={event=>{
      const text=event.target.value;
      setValue(text);
      try {
        if(getStoredSession()?.user.id!==owner)throw Error();
        if(text)localStorage.setItem(storageKey,text);else localStorage.removeItem(storageKey);
        setSaved(true);
      } catch {setSaved(false);}
    }}/>{!saved && <small role="alert">Notiz konnte nicht gespeichert werden.</small>}
  </details>;
}
