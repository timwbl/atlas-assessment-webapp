"use client";

import { Pending } from "@/components/ui/Pending";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import type { AtlasIconName } from "./AtlasIcon";
import { DownloadCard } from "./DownloadCard";
import { DownloadSections } from "./DownloadSections";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { ExerciseTerm, useExerciseTerm } from "./ExerciseTerm";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { downloadBlocksForSemester, DOWNLOAD_SEMESTERS, loadAnkiDownloads, loadSummaryDownloads,
  SUMMARY_DOWNLOADS_CHANGED_EVENT, type SummaryDownload } from "@/lib/summaryDownloads";
import { examLabel, normalizedBlockId, semesterConfig, studyProfileForLegacyId, type ExamId } from "@/lib/studyProgram";
import { searchWords } from "@/lib/lectureSearch";
import { exerciseExamFilter } from "@/lib/practicePool";
import styles from "./StudyFiles.module.css";

export function DownloadLibrary({anki=false}:{anki?:boolean}) {
  const term=useExerciseTerm();
  const {hydrated,settings}=useUserStudyContext();
  const key=JSON.stringify([anki,term.owner]);
  const [loaded,setLoaded]=useState<{key:string;items:SummaryDownload[]}>();
  const downloads=loaded?.key===key ? loaded.items : undefined;
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  const title=anki?"Anki-Stapel":"Zusammenfassungen";
  const reload=()=>setRetry(n=>n+1);

  useEffect(()=>{
    let active=true;
    setError(false);
    // Guest access to public decks is independent of study or membership checks.
    const request=anki ? loadAnkiDownloads() : loadSummaryDownloads({strict:true});
    request.then(items=>{if(active)setLoaded({key,items})}).catch(()=>{if(active)setError(true)});
    window.addEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT,reload);
    return ()=>{active=false;window.removeEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT,reload)};
  },[anki,retry,key]);

  return <main id="top" className={"shell "+styles.page}>
    <h1 className="sr-only">{title}</h1>
    <DownloadSections active={anki?"anki":"summaries"} term={term}/>
    <Files key={[term.year,term.semester,term.owner,anki].join(":")}
      {...{term,downloads,hydrated,settings,error,reload,title,anki}}/>
  </main>;
}

function Files({term,downloads,settings,hydrated,error,reload,title,anki}:{
  term:ReturnType<typeof useExerciseTerm>;downloads?:SummaryDownload[];settings:ReturnType<typeof useUserStudyContext>["settings"];
  hydrated:boolean;error:boolean;reload:()=>void;title:string;anki:boolean;
}) {
  const [query,setQuery]=useState("");
  const [blockId,setBlock]=useState("");
  const [exam,setExam]=useState<ExamId|null>();
  const [all,setAll]=useState(false);
  const {semester}=term;
  const selected=studyProfileForLegacyId(semester);
  const config=selected&&semesterConfig(selected.semester,selected.studyYear);
  const scope=exerciseExamFilter(semester,settings,exam);
  const allowed=scope&&config?.exams[scope]?.blocks;
  const blocks=semester ? downloadBlocksForSemester(semester).filter(b=>{
    const id=b.canonicalBlockId||normalizedBlockId(b.title);
    return !allowed|| (!!id&&allowed.includes(id));
  }) : [];
  const publicList=anki && (!semester || all);
  const active=blocks.find(b=>b.id===blockId);
  const words=searchWords(query).split(" ").filter(Boolean);
  const matches=(downloads||[]).filter(item=>{
    if(!publicList && (item.semester!==semester||!blocks.some(b=>b.id===item.blockId)||active&&active.id!==item.blockId))return false;
    const text=searchWords([item.title,item.blockTitle,item.description,item.version].join(" "));
    return words.every(word=>text.includes(word));
  });
  const filter=!!(query||blockId||scope);
  const options=config?.defaultExamGroup||[];
  function chooseExam(value:ExamId|null){setExam(value);setBlock("");}
  return <>
    <div className={styles.controls}>
      <ExerciseTerm term={term} compact/>
      <label className={styles.search}>
        <Search aria-hidden size={20}/>
        <input type="search" aria-label={title+" suchen"} name={anki?"atlas-anki-search":"atlas-summary-download-search"}
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} inputMode="search"
          value={query} onChange={e=>setQuery(e.target.value)} placeholder={title+" suchen"}/>
      </label>
      {!publicList && semester && <AtlasDropdown ariaLabel={"Block auswählen, "+(active?.title||"alle Blöcke")}
        value={active?.id||""} onChange={setBlock}
        options={[{value:"",label:"Alle Blöcke"},...blocks.map(b=>({value:b.id,label:b.title}))]}/>}
    </div>
    {anki&&semester&&<div className={styles.choices} role="group" aria-label="Stapelauswahl">
      <button type="button" aria-pressed={!all} onClick={()=>setAll(false)}>Dieses Semester</button>
      <button type="button" aria-pressed={all} onClick={()=>setAll(true)}>Alle Stapel</button>
    </div>}
    {!publicList&&options.length>1&&<div className={styles.choices} role="group" aria-label="Prüfung filtern">
      <button type="button" aria-pressed={!scope} onClick={()=>chooseExam(null)}>Alle Prüfungen</button>
      {options.map(id=><button key={id} type="button" aria-pressed={scope===id} onClick={()=>chooseExam(id)}>{examLabel(id)}</button>)}
    </div>}
    {error ? <div className={styles.status} role="alert">
      <p>Die {title} konnten nicht geladen werden. Prüfe die Verbindung.</p>
      <button className={styles.action} type="button" onClick={reload}>Erneut laden</button>
    </div> : !downloads || (!hydrated && !semester && !publicList) ? <Pending shape="list" layout="cards" label={title+" laden"}/> :
      !downloads.length ? <p className={styles.status} role="status">Es wurden noch keine {title} veröffentlicht.</p> :
      !semester && !publicList ? <p role="status" className={styles.status}>
        {term.year?"Für dieses Studienjahr sind keine Unterlagen verfügbar. ":""}Wähle oben ein Fachsemester.</p> :
      !matches.length ? <div className={styles.status}>
        <p role="status">{filter?"Keine passenden "+title+".":"Für dieses Semester gibt es noch keine "+title+"."}</p>
        {filter&&<button className={styles.action} type="button" onClick={()=>{setQuery("");chooseExam(null)}}>Alle Filter löschen</button>}
        {!filter&&!anki&&<p>Wähle oben ein anderes Semester.</p>}
      </div> : <>
        <p role="status" className={styles.count}>{matches.length} {matches.length===1?"Datei":"Dateien"}</p>
        {DOWNLOAD_SEMESTERS.map(period=>{
          const items=matches.filter(d=>d.semester===period.id);
          if(!items.length)return null;
          return <section key={period.id} aria-label={period.title}>
            {publicList&&<h2 className={styles.count}>{period.title}</h2>}
            <div className="catalog-card-grid">
              {downloadBlocksForSemester(period.id).flatMap(block=>items.filter(f=>f.blockId===block.id)
                .sort((a,b)=>b.uploadDate.localeCompare(a.uploadDate))
                .map(file=><DownloadCard key={file.id} file={file} block={block} showCopyright={!anki}
                  icon={anki?"layers":summaryBlockIcon(block.title,block.subtitle)}/>))}
            </div>
          </section>;
        })}
        {anki&&<details><summary>Anki-Stapel importieren</summary><p>Öffne die geladene APKG-Datei mit Anki und bestätige dort den Import.</p></details>}
      </>}
  </>;
}
function summaryBlockIcon(title: string, subtitle?: string): AtlasIconName {
  const normalized = normalizeText(`${title} ${subtitle || ""}`);
  const number = title.match(/\d+/)?.[0] || "";
  if (normalized.includes("herz") || normalized.includes("atmung") || normalized.includes("gasaustausch")) return "cardio";
  if (normalized.includes("verdauung") || normalized.includes("metabolismus")) return "metabolism";
  if (normalized.includes("niere") || normalized.includes("elektrolyt") || normalized.includes("saure")) return "kidney";
  if (normalized.includes("blut") || normalized.includes("abwehr") || normalized.includes("immun")) return "blood";
  if (normalized.includes("endokrinologie") || normalized.includes("endokrin") || normalized.includes("reproduktion")) return "endocrine";
  if (normalized.includes("zns") || normalized.includes("sinnesorgane") || normalized.includes("verhalten")) return "neuro";
  const fallback: Record<string, AtlasIconName> = {
    "1": "heart",
    "2": "cells",
    "3": "atom",
    "4": "pulse",
    "5": "ethics",
    "6": "planetary",
    "7": "psychosocial",
    "8": "movement",
    "9": "development"
  };
  return fallback[number] || "book";
}

function normalizeText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}
