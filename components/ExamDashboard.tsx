"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { useReadinessPreview } from "./useReadinessPreview";
import { useLearningSources } from "./mobile/useMobileLearningData";
import { useExamSupplement } from "./useExamSupplement";
import { getStoredSession } from "@/lib/supabaseClient";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { AtlasIcon } from "./AtlasIcon";
import { ReadinessCaption } from "./BlockReadinessCard";
import { blockHref, blockTermId } from "@/lib/blockNavigation";
import { animateBlockGroup, BlockBrowser } from "./BlockBrowser";
import { examBlocks, registeredBlock } from "@/lib/blockRegistry";
import { TrainingChoices } from "./TrainingChoices";
import { blockPoolId, practiceBlock, practiceExamId, practiceHref } from "@/lib/practicePool";
import { blockMatchesExam, catalogMatchesExam } from "@/lib/altfragenCatalog";
import { isAltfragenValue, practiceCatalogId, examLabel } from "@/lib/studyProgram";
import { examInsights, catalogInsights } from "@/lib/examInsights";
import { activeExam, examTerms, profileTerm, termSettings } from "@/lib/examSemester";
import { ScoreFailure, ExamScore, ReadinessBreakdown, ReadinessGuide, ReadinessSources, sourceLabels, readinessTitle, readinessStatus } from "./ExamProgress";
import styles from "./ExamProgress.module.css";

const terms = examTerms.map(term=>({value:term.id,label:term.label}));
type Data = ReturnType<typeof examInsights>;

function Detail({label,n,d}:{label:string;n:number;d:number}) {
  return <div className={styles.detail}><span>{label}</span><b>{d ? `${Math.round(n/d*100)} % · ${n}/${d}` : "–"}</b></div>;
}

export function ExamDashboard({initialTerm,initialExam,initialFocus}:{initialTerm?:string;initialExam?:string;initialFocus?:string}) {
  const {settings,hydrated,updateSettings}=useUserStudyContext();
  const owner=getStoredSession()?.user.id || "";
  const saved=profileTerm(settings);
  const [focus,setFocus]=useState(registeredBlock(initialFocus)?.atlasId || "");
  const [choice,setChoice]=useState<{id:string;exam?:string;owner:string}>();
  const chosen=choice?.owner===owner ? choice : undefined;
  const term=examTerms.find(t=>t.id===(chosen?.id ?? initialTerm)) || saved;
  const exam=term && activeExam(term,settings,chosen ? chosen.exam : initialExam);
  const semester = term ? practiceCatalogId(term.semester, term.year) : "";
  const learning=useLearningSources({semester,includeBase:!!semester,includeEkp:term?.year==="year4"});
  const {progress}=learning;
  const {catalogs,pending,access,failure,retry}=useExamSupplement(term,learning);
  const data=useMemo(()=>!pending && term && exam ? examInsights(catalogs,progress,term.year,exam) : null,
    [catalogs,progress,term,exam,pending]);
  const scope=term && exam ? term.id+":"+exam : "";
  const cached=useReadinessPreview(owner,scope,data,pending,access);
  const visible=pending ? cached : data;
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
    return {blocks,past};
  },[catalogs,term,exam]);
  const entries=useMemo(()=>!term || !exam || pending ? [] : examBlocks(term.year,exam).map(block=>{
    const items=groups.blocks.get(block.atlasId);
    const score=items?.length ? catalogInsights(items,progress) : null;
    const status=score?.totals.total
      ? `Readiness ${score.index}/100${score.totals.seen ? "" : " · Startwert"}` : "Noch keine Übungen";
    return {block,score,status};
  }),[term,exam,pending,groups,progress]);
  const perBlock=entries.length>0 && term && exam && !failure && <section className={styles.byBlock}>
    <h2>Readiness pro Block</h2>
    <p>Für die einzelnen Blöcke zählen nur deine Übungsfragen.</p>
    <BlockBrowser area="progress" entries={entries} selected={focus} onSelect={key=>{
      setFocus(key);
      const params = new URLSearchParams({term:term.id,exam:exam});
      const block=registeredBlock(key);
      if(block)params.set("focus",block.id);
      window.history.replaceState(null,"","/progress/exams?"+params);
    }} onLocate={block=>{
      const href=blockHref("progress",block);
      setFocus(block.atlasId);
      setChoice({id:blockTermId(block),exam:block.exam,owner});
      window.history.replaceState(null,"",href);
    }}>
      {block=>{
        const score=entries.find(e=>e.block===block)?.score;
        if (!score?.totals.total) return <p role="status">Sobald Übungen vorliegen, erscheint hier deine Readiness.</p>;
        const id=blockPoolId(block.atlasId);
        const running=!!progress[id]?.activeSession?.questionOrder.length;
        return <div className={styles.blockData}>
          <div>
            <div className={styles.blockScore} aria-label={`Readiness ${score.index} von 100`}>
              <strong>{score.index}/100</strong>
              <span className={styles.pointTrack} aria-hidden="true"><i style={{width:score.index+"%"}}/></span>
            </div>
            <p><ReadinessCaption data={score}/></p>
          </div>
          <ReadinessBreakdown data={score}/>
          <Link className="learn-link" prefetch={false} href={practiceHref(id)+(running?"?resume=1":"")}>
            {running?"Fortsetzen":"Kurztraining"} <AtlasIcon name="chevronRight" size={17}/>
          </Link>
        </div>;
      }}
    </BlockBrowser>
  </section>;
  const mix=term && exam ? practiceExamId(term.year,exam) : "";
  const today=data?.today;
  const resume=today && progress[today.id]?.activeSession;
  const running=!!progress[mix]?.activeSession?.questionOrder.length;
  function selectTerm(id:string, selectedExam?:string) {
    if ((id!==term?.id || selectedExam!==exam) && /^year[123]-/.test(id)) animateBlockGroup("progress");
    setChoice({id,exam:selectedExam,owner});
    setFocus("");
    const params = new URLSearchParams({term:id});
    if (selectedExam) params.set("exam",selectedExam);
    window.history.replaceState(null,"","/progress/exams?"+params);
  }
  const edited=term && term.id!==saved?.id;
  return <main id="top" className={`shell atlas-subpage-shell learning-page ${styles.page}`}>
    <Link prefetch={false} className="learn-link" href="/progress"><AtlasIcon name="chevronLeft" size={16}/>Lernfortschritt</Link>
    <h1>Prüfungsübersicht</h1>
    {hydrated && <div className={styles.controls}>
      <div className={styles.form}>
        <div className={styles.picker}>
          <span>Semester</span>
          <AtlasDropdown ariaLabel="Semester" value={term?.id || ""} options={terms} placeholder="Semester wählen"
            onChange={id=>selectTerm(id)}/>
        </div>
        {term && term.exams.length>1 && <div className={styles.picker}>
          <span>Prüfung</span>
          <div className={styles.segment} role="group" aria-label="Prüfung">
            {term.exams.map(value=><button key={value} type="button" aria-pressed={exam===value}
              onClick={()=>selectTerm(term.id,value)}>{examLabel(value)}</button>)}
          </div>
        </div>}
      </div>
      {edited && term && term.exams.length>0 && <div className={styles.change}>
        <button type="button" className="learn-link" onClick={()=>updateSettings(termSettings(settings,term))}>
          {term.semester ? "Als mein Semester speichern" : "Als Studienjahr speichern"}
        </button>
        {saved && <button type="button" className="learn-link" onClick={()=>{setFocus("");setChoice({id:saved.id,owner})}}>Zurück zur Profilwahl</button>}
      </div>}
    </div>}
    {failure && <ScoreFailure message={failure} retry={retry}/>}
    {pending && !cached ? (!failure && <section className={styles.surface} data-score-state="pending" aria-busy="true">
      <div className={styles.overview}>
        <Pending shape="detail" label="Prüfungsfortschritt berechnen"/>
        <div><h2>{exam ? examLabel(exam)+" · Readiness" : "Readiness"}</h2></div>
      </div>
    </section>) : !term ?
      <section className={styles.surface}><h2>Für welches Semester lernst du?</h2>
        <p>Wähle oben dein Semester. Wenn du die Auswahl speicherst, öffnet ATLAS künftig direkt die passenden Prüfungen.</p></section> :
      !exam || !visible?.totals.total ? <><section className={styles.surface}>
        <h2>{!exam ? "Inhalte folgen" : `${examLabel(exam)} · Noch keine verfügbaren Fragen`}</h2>
        <p>{!exam ? "Für dieses Studienjahr sind noch keine Prüfungen hinterlegt." : "Hier erscheinen deine Ergebnisse, sobald für dich Fragen zu dieser Prüfung verfügbar sind."}</p>
        {exam && <Link prefetch={false} className="learn-link" href={`/altfragen?year=${term.year}&exam=${exam}`}>Altfragen öffnen →</Link>}
      </section>{perBlock}</> :
      <div className={styles.stack} key={term.id+exam}>
        <section className={styles.surface} aria-label="Prüfungsfortschritt" data-score-state={cached ? "saved" : "current"}>
          <div className={styles.overview}>
            <ExamScore entryKey={scope} data={visible} detail/>
            <div><h2>{examLabel(exam)} · {visible.split ? "Gesamt-Readiness" : "Readiness"}</h2>
              <p>{!data ? "Letzter Stand" :
                <>{!data.split && `${readinessTitle(data)} · `}{readinessStatus(data)}</>}</p></div>
          </div>
          <ReadinessSources data={visible}/>
          <div className={styles.contributions}>
            <h3>Deine Readiness-Punkte</h3>
            <ReadinessBreakdown data={visible}/>
          </div>
          {data && <><ReadinessGuide data={data}/>
          {exam==="EKP" && data.sources.practice.total>0 && <div className={styles.next}>
            <div><small>4. Studienjahr · EKP</small><h3>{data.practice.total>0 ? data.self.total>0 ? "Übungsfragen und Selbsttest" : "Übungsfragen" : "Selbsttestfragen"}</h3></div>
            <Link prefetch={false} className="btn-primary" href="/assessments?year=year4">Zu den Übungen</Link>
          </div>}
          {exam!=="EKP" && data.practice.total>0 && <div className={styles.next}>
            <div><small>Übungsfragen · alle Blöcke</small><h3>{data.practice.total} Fragen{running ? "" : " · Prüftiefe wählen"}</h3></div>
            <Link className="btn-primary" prefetch={false} href={practiceHref(mix)+(running?"?resume=1":"")}>
              {running ? "Runde fortsetzen" : "Kurztraining öffnen"}
            </Link>
          </div>}
          </>}
        </section>
        {data && <>{perBlock}
        {!!groups.past.length && <section className={styles.surface}>
          <h2>{exam==="EKP" ? "Altprüfungsfragen" : "Altfragen"}</h2>
          {exam==="EKP" ? groups.past.map(item=><details key={item.id} className={styles.fold}>
            <summary>{item.title}</summary>
            <TrainingChoices id={item.id} sources={[item]} progress={progress} title={item.title} altfragen/>
          </details>) : <Link prefetch={false} className="learn-link" href={`/altfragen?year=${term.year}&exam=${exam}`}>
            Kurztraining · {examLabel(exam)} <AtlasIcon name="chevronRight" size={16}/></Link>}
        </section>}
        {today && <details className={styles.surface}>
          <summary>Heute empfohlen · {today.title}</summary>
          <div className={styles.next}>
            <div><small>{resume ? "Laufende Runde" : "Adaptiv"}</small>
              <h3>{today.counts.seen} von {today.counts.total} Fragen bearbeitet</h3></div>
            <Link className="btn-primary" prefetch={false}
              href={`/quiz/${encodeURIComponent(today.id)}?${resume?"resume=1":"mode=training&quick=adaptive&limit=20"}`}>
              {resume ? "Fortsetzen" : `${Math.min(20,today.counts.total)} Fragen üben`}
            </Link>
          </div>
        </details>}
        <ExamBreakdown data={data} ekp={exam==="EKP"}/></>}
      </div>}
  </main>;
}

function ExamBreakdown({data,ekp}:{data:Data;ekp:boolean}) {
  return <>
    <section className={styles.surface}>
      <h2>Trefferquoten</h2>
      {(["past","practice"] as const).map(key=>{
        const {total,first,last}=data.sources[key];
        return total>0 && <div key={key}>
          {data.split && <h3 className={styles.sourceTitle}>{sourceLabels(data)[key]}</h3>}
          <Detail label="Beim ersten Versuch" n={first.correct} d={first.known}/>
          <Detail label="Beim letzten Versuch je Frage" n={last.correct} d={last.known}/>
        </div>;
      })}
    </section>
    <section className={styles.surface}>
      <details className={styles.fold}>
        <summary>{ekp ? "Kataloge" : "Blöcke und Fächer"}</summary>
        {data.groups.map(([label,c])=><Detail key={label} label={label} n={c.seen} d={c.total}/>)}
      </details>
      <details className={styles.fold}>
        <summary>Fragenabdeckung</summary>
        {!!data.practice.total && <Detail label="Übungsfragen" n={data.practice.seen} d={data.practice.total}/>}
        {!!data.past.total && <Detail label={sourceLabels(data).past} n={data.past.seen} d={data.past.total}/>}
        {!!data.self.total && <Detail label="Selbsttestfragen" n={data.self.seen} d={data.self.total}/>}
      </details>
    </section>
    <Link prefetch={false} className="learn-link" href="/progress/journal"><AtlasIcon name="book" size={17}/> Fehlerjournal öffnen</Link>
  </>;
}
