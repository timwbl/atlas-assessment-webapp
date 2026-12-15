"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadAssessmentById } from "@/lib/assessmentClient";
import { historyFromAttempt, mergeQuestionHistory } from "@/lib/progressStore";
import { getStoredSession } from "@/lib/supabaseClient";
import { stableOptionId } from "@/lib/score";
import type { Assessment, AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { useLearningCatalog } from "./useLearningCatalog";
import { EkpHistory } from "./EkpHistory";
import { QuestionExplanationPanel } from "./QuestionExplanationPanel";
import { QuestionImages } from "./QuestionImages";

export function ErrorJournal() {
  const {catalogs,progress,owner,error,loading} = useLearningCatalog();
  const [archive,setArchive] = useState(false);
  const [selected,setSelected] = useState("");
  const groups = catalogs.map(catalog => {
    const stats = progress[catalog.id]?.questionStats;
    const ids = catalog.questionIds.filter(id => stats?.[id]?.wrong > 0 && stats[id].lastCorrect === archive)
      .sort((a,b) => (stats[b].lastAnsweredAt || "").localeCompare(stats[a].lastAnsweredAt || ""));
    return {catalog,ids};
  }).filter(group => group.ids.length);
  const total = groups.reduce((sum,group) => sum+group.ids.length,0);
  return <main className="shell atlas-subpage-shell learning-page">
    <Link className="learn-link" href="/progress">‹ Lernfortschritt</Link>
    <h1>Fehlerjournal</h1>
    <p>Nach einer richtigen Antwort wandert die Frage ins Archiv. Bei einem neuen Fehler erscheint sie wieder hier.</p>
    <div className="learn-confidence"><div>{["Offen","Archiv"].map((label,i) =>
      <button key={label} aria-pressed={archive === !!i} onClick={() => {setArchive(!!i);setSelected("");}}>{label}</button>)}</div>
      <span aria-live="polite">{loading ? "Laden …" : `${total} ${total===1?"Frage":"Fragen"}`}</span></div>
    {error && <p role="alert">{error}</p>}
    {!loading && !error && !total && <p className="card p-5">{archive ? "Hier findest du korrigierte Fehler." : "Keine offenen Fehler in deinen verfügbaren Katalogen."}</p>}
    {groups.map(({catalog,ids}) =>
      <section key={catalog.id} className="card p-4">
        <button className="journal-heading" aria-expanded={selected === catalog.id}
          onClick={() => setSelected(selected === catalog.id ? "" : catalog.id)}>
          <span><small>{catalog.block} · {catalog.lectureCode}</small>{catalog.title}</span>
          <strong>{ids.length} {selected===catalog.id ? "−" : "+"}</strong>
        </button>
        {selected === catalog.id && <JournalGroup key={owner+":"+catalog.id} {...{catalog,ids,owner}} progress={progress[catalog.id]} />}
      </section>)}
  </main>;
}

function JournalGroup({catalog,ids,progress,owner}: {catalog:AssessmentSummary;ids:string[];progress:AssessmentProgress;owner:string}) {
  const [source,setSource] = useState<Assessment|null>();
  const [limit,setLimit] = useState(10);
  const [chosen,setChosen] = useState<string[]>([]);
  const selected=chosen.filter(id=>ids.includes(id));
  useEffect(() => {
    let active=true;
    void loadAssessmentById(catalog.id).then(value => {if(active)setSource(value);}).catch(()=>{if(active)setSource(null);});
    return () => { active=false; };
  },[catalog.id]);
  if(!source) return <p className="mt-3">{source===null ? "Katalog nicht verfügbar." : "Fragen laden …"}</p>;
  const history = mergeQuestionHistory(...progress.attempts.map(historyFromAttempt),progress.questionHistory);
  const href=(items:string[])=>`/quiz/${encodeURIComponent(catalog.id)}?mode=training&quick=single&${new URLSearchParams(items.map(id=>["question",id]))}`;
  return <>
  {ids.length>1 && <div className="journal-select">
    <span>{selected.length} von maximal 20 ausgewählt</span>
    {!!selected.length && <Link className="learn-link" prefetch={false} href={href(selected)}>Auswahl üben →</Link>}
  </div>}
  {ids.slice(0,limit).map(id => {
    const question = source.questions.find(q => q.id===id);
    if(!question) return null;
    const stat = progress.questionStats[id];
    const visits=history[id];
    const previous=visits?.find(visit=>visit.status !== "correct");
    return <article key={id} className="journal-item">
      <small>{stat.wrong} von {stat.seen} {stat.seen===1 ? "Versuch" : "Versuchen"} mit Fehlern
        {previous?.confidence==="sure" && " · Zuletzt sicher falsch beantwortet"}</small>
      {ids.length>1 && <label className="journal-pick"><input type="checkbox" checked={selected.includes(id)}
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
  {limit<ids.length && <button className="learn-link" onClick={()=>setLimit(limit+10)}>Weitere Fragen zeigen</button>}</>;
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
