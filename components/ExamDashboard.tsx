"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { useLearningCatalog } from "./useLearningCatalog";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { AtlasIcon } from "./AtlasIcon";
import { BlockReadinessCard } from "./BlockReadinessCard";
import { TrainingChoices } from "./TrainingChoices";
import { blockPoolId, practiceBlock, practiceExamId, practiceHref } from "@/lib/practicePool";
import { blockMatchesExam, catalogMatchesExam } from "@/lib/altfragenCatalog";
import { isAltfragenValue } from "@/lib/studyProgram";
import { READINESS_WEIGHTS, examInsights } from "@/lib/examInsights";
import { activeExam, examTerms, profileTerm, termSettings } from "@/lib/examSemester";
import { stages } from "@/lib/training";
import { examLabel } from "@/lib/studyProgram";
import { ExamCounts, ExamScore, ReadinessSources, sourceLabels, readinessTitle, useExamClock } from "./ExamProgress";
import styles from "./ExamProgress.module.css";

const terms = examTerms.map(term=>({value:term.id,label:term.label}));
type Data = ReturnType<typeof examInsights>;

function Detail({label,n,d}:{label:string;n:number;d:number}) {
  return <div className={styles.detail}><span>{label}</span><b>{d ? `${Math.round(n/d*100)} % · ${n}/${d}` : "–"}</b></div>;
}

export function ExamDashboard({initialTerm,initialExam}:{initialTerm?:string;initialExam?:string}) {
  const {settings,hydrated,updateSettings}=useUserStudyContext();
  const {catalogs,progress,loading,owner,error,ekpLoading}=useLearningCatalog();
  const saved=profileTerm(settings);
  const [choice,setChoice]=useState<{id:string;exam?:string;owner:string}>();
  const chosen=choice?.owner===owner ? choice : undefined;
  const term=examTerms.find(t=>t.id===(chosen?.id ?? initialTerm)) || saved;
  const exam=term && activeExam(term,settings,chosen ? chosen.exam : initialExam);
  const now=useExamClock();
  const data=useMemo(()=>term && exam ? examInsights(catalogs,progress,term.year,exam,now) : null,
    [catalogs,progress,term,exam,now]);
  const groups=useMemo(()=>{
    const blocks=new Map<string,typeof catalogs>();
    const past:typeof catalogs=[];
    if (exam && term) for(const item of catalogs) {
      const id=practiceBlock(item);
      if (id && blockMatchesExam(id,term.year,exam)) {
        const list=blocks.get(id) || [];
        list.push(item);
        blocks.set(id,list);
      } else if (isAltfragenValue(item.block) && catalogMatchesExam(item,term.year,exam)) past.push(item);
    }
    return {blocks:[...blocks].sort(([a],[b])=>a.localeCompare(b,"de",{numeric:true})),past};
  },[catalogs,term,exam]);
  const mix=term && exam ? practiceExamId(term.year,exam) : "";
  const today=data?.today;
  const resume=today && progress[today.id]?.activeSession;
  const running=!!progress[mix]?.activeSession?.questionOrder.length;
  const edited=term && term.id!==saved?.id;
  return <main id="top" className={`shell atlas-subpage-shell learning-page ${styles.page}`}>
    <Link className="learn-link" href="/progress"><AtlasIcon name="chevronLeft" size={16}/>Lernfortschritt</Link>
    <h1>Prüfungsübersicht</h1>
    {hydrated && <div className={styles.controls}>
      <div className={styles.form}>
        <div className={styles.picker}>
          <span>Semester</span>
          <AtlasDropdown ariaLabel="Semester" value={term?.id || ""} options={terms} placeholder="Semester wählen"
            onChange={id=>setChoice({id,owner})}/>
        </div>
        {term && term.exams.length>1 && <div className={styles.picker}>
          <span>Prüfung</span>
          <div className={styles.segment} role="group" aria-label="Prüfung">
            {term.exams.map(value=><button key={value} type="button" aria-pressed={exam===value}
              onClick={()=>setChoice({id:term.id,exam:value,owner})}>{examLabel(value)}</button>)}
          </div>
        </div>}
      </div>
      {edited && term && term.exams.length>0 && <div className={styles.change}>
        <button type="button" className="learn-link" onClick={()=>updateSettings(termSettings(settings,term))}>
          {term.semester ? "Als mein Semester speichern" : "Als Studienjahr speichern"}
        </button>
        {saved && <button type="button" className="learn-link" onClick={()=>setChoice({id:saved.id,owner})}>Zurück zur Profilwahl</button>}
      </div>}
    </div>}
    {error && <p role="alert">{error}</p>}
    {!hydrated || loading || (term?.year==="year4" && ekpLoading) ? <p role="status">Prüfungsstand laden …</p> : !term ?
      <section className={styles.surface}><h2>Für welches Semester lernst du?</h2>
        <p>Wähle oben dein Semester. Wenn du die Auswahl speicherst, öffnet ATLAS künftig direkt die passenden Prüfungen.</p></section> :
      !exam || !data?.totals.total ? <section className={styles.surface}>
        <h2>{!exam ? "Inhalte folgen" : `${examLabel(exam)} · Noch keine verfügbaren Fragen`}</h2>
        <p>{!exam ? "Für dieses Studienjahr sind noch keine Prüfungen hinterlegt." : "Hier erscheinen deine Ergebnisse, sobald für dich Fragen zu dieser Prüfung verfügbar sind."}</p>
        {exam && <Link className="learn-link" href={`/altfragen?year=${term.year}&exam=${exam}`}>Altfragen öffnen →</Link>}
      </section> :
      <div className={styles.stack} key={term.id+exam}>
        <section className={styles.surface} aria-label="Prüfungsfortschritt">
          <div className={styles.overview}>
            <ExamScore data={data}/>
            <div><h2>{examLabel(exam)} · {data.split ? "Gesamt-Readiness" : "Readiness"}</h2>
              <p>{data.split ? (data.index===null ? "Ab 20 auswertbaren Erstversuchen je Fragenart." :
                "Gewichteter Lernstand aus beiden Fragenarten.") :
                `Nur ${readinessTitle(data)}${data.index===null ? " · Ab 20 auswertbaren Erstversuchen" : ""}`}</p></div>
          </div>
          <ReadinessSources data={data}/>
          <ExamCounts data={data}/>
          {data.self.total>0 && <div className={styles.next}>
            <div><small>4. Studienjahr · EKP</small><h3>Selbsttestfragen</h3></div>
            <Link className="btn-primary" href="/assessments?year=year4">Zu den Übungen</Link>
          </div>}
          {data.practice.total>0 && <div className={styles.next}>
            <div><small>Übungsfragen · alle Blöcke</small><h3>{data.practice.total} Fragen{running ? "" : " · Prüftiefe wählen"}</h3></div>
            <Link className="btn-primary" prefetch={false} href={practiceHref(mix)+(running?"?resume=1":"")}>
              {running ? "Runde fortsetzen" : "Kurztraining öffnen"}
            </Link>
          </div>}
        </section>
        {!!groups.blocks.length && <section className={styles.surface}>
          <h2>Readiness pro Block</h2>
          <p>Die Blockwerte basieren auf deinen Übungsfragen. In der Gesamt-Readiness zählen freigeschaltete Altfragen zu 65 %.</p>
          {groups.blocks.map(([block,items])=><BlockReadinessCard key={block} id={blockPoolId(block)}
            catalogs={items} progress={progress}/>)}
        </section>}
        {!!groups.past.length && <section className={styles.surface}>
          <h2>{exam==="EKP" ? "Altprüfungsfragen" : "Altfragen"}</h2>
          {exam==="EKP" ? groups.past.map(item=><details key={item.id} className={styles.fold}>
            <summary>{item.title}</summary>
            <TrainingChoices id={item.id} sources={[item]} progress={progress} title={item.title} altfragen/>
          </details>) : <Link className="learn-link" href={`/altfragen?year=${term.year}&exam=${exam}`}>
            Kurztraining · {examLabel(exam)} <AtlasIcon name="chevronRight" size={16}/></Link>}
        </section>}
        {today && <details className={styles.surface}>
          <summary>Heute empfohlen · {today.title}</summary>
          <div className={styles.next}>
            <div><small>{resume ? "Laufende Runde" : "Adaptiv"}</small>
              <h3>{today.counts.due} fällig · {today.counts.weak} unsicher</h3></div>
            <Link className="btn-primary" prefetch={false}
              href={`/quiz/${encodeURIComponent(today.id)}?${resume?"resume=1":"mode=training&quick=adaptive&limit=20"}`}>
              {resume ? "Fortsetzen" : `${Math.min(20,today.counts.total)} Fragen üben`}
            </Link>
          </div>
        </details>}
        <ExamBreakdown data={data} ekp={exam==="EKP"}/>
      </div>}
  </main>;
}

function ExamBreakdown({data,ekp}:{data:Data;ekp:boolean}) {
  const groups=[...data.groups].sort(([,a],[,b])=>b.due-a.due || b.weak-a.weak);
  return <>
    <section className={styles.surface}>
      <h2>Trefferquoten</h2>
      {(["past","practice"] as const).map(key=>{
        const {total,first,last}=data.sources[key];
        return total>0 && <div key={key}>
          {data.split && <h3 className={styles.sourceTitle}>{sourceLabels(data)[key]}</h3>}
          <Detail label="Beim ersten Versuch" n={first.correct} d={first.known}/>
          <Detail label={last.known===1?"Letzte Antwort":`Letzte ${last.known||100} Antworten`} n={last.correct} d={last.known}/>
        </div>;
      })}
      <details className={styles.hint}><summary>Wie wird die Readiness berechnet?</summary>
        {data.split && <p>Für die Gesamt-Readiness zählen {sourceLabels(data).past} zu {READINESS_WEIGHTS.past} % und {sourceLabels(data).practice} zu {READINESS_WEIGHTS.practice} %. ATLAS rundet erst nach der Gewichtung.</p>}
        <p>Je Fragenart zählen der Anteil gefestigter Fragen zu 50 %, die Trefferquote der letzten bis zu 100 Antworten zu 30 % und die der auswertbaren Erstversuche zu 20 %. Jeder Wert erscheint ab 20 belegten Erstversuchen und 20 gespeicherten Antworten. Die Readiness ist keine Bestehensprognose.</p>
        <p>Es zählen vollständige Antworten aus abgeschlossenen Runden. Teilpunkte gelten hier als Fehler. Ältere Verläufe können lückenhaft sein.</p>
      </details>
    </section>
    <section className={styles.surface}>
      <details className={styles.fold}>
        <summary>{ekp ? "Kataloge" : "Blöcke und Fächer"}</summary>
        {groups.map(([label,c])=><div key={label} className={styles.detail}><span>{label}</span>
          <b>{c.due} fällig · {c.weak} unsicher</b></div>)}
      </details>
      <details className={styles.fold}>
        <summary>Fragenabdeckung und Lernstufen</summary>
        {!!data.practice.total && <Detail label="Übungsfragen" n={data.practice.seen} d={data.practice.total}/>}
        {!!data.past.total && <Detail label="Altprüfungsfragen" n={data.past.seen} d={data.past.total}/>}
        {!!data.self.total && <Detail label="Selbsttestfragen" n={data.self.seen} d={data.self.total}/>}
        <div className={styles.stages}>{stages.map(name=><div key={name}>
          <span>{name}</span><div><i style={{width:`${data.byStage[name]*100/data.totals.total}%`}}/></div><b>{data.byStage[name]}</b>
        </div>)}</div>
        <p>Nach zwei richtigen Antworten mit mindestens 24 Stunden Abstand gilt eine Frage als gefestigt. Weitere Wiederholungen folgen nach 3, 7, 14 und 30 Tagen. Früheres Üben verlängert die Frist nicht.</p>
        <p>Fehler, geratene und unsichere Antworten starten die Reihe neu. Sie bleiben als «Unsicher» sichtbar. «Fällig» zeigt die übrigen Fragen, deren Wiederholung ansteht.</p>
      </details>
    </section>
    <Link className="learn-link" href="/progress/journal"><AtlasIcon name="book" size={17}/> Fehlerjournal öffnen</Link>
  </>;
}
