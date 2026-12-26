"use client";

import { Pending } from "@/components/ui/Pending";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { blockHref } from "@/lib/blockNavigation";
import { BlockBrowser } from "./BlockBrowser";
import { registeredBlock, blockTitle } from "@/lib/blockRegistry";
import { DownloadCard } from "./DownloadCard";
import { DownloadSections } from "./DownloadSections";
import { ExerciseTerm, useExerciseTerm } from "./ExerciseTerm";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { downloadBlocksForSemester, DOWNLOAD_SEMESTERS, loadAnkiDownloads, loadSummaryDownloads,
  formatFileSize, SUMMARY_DOWNLOADS_CHANGED_EVENT, type SummaryDownload } from "@/lib/summaryDownloads";
import { examLabel, semesterConfig, studyProfileForLegacyId, type ExamId } from "@/lib/studyProgram";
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
  const selected=studyProfileForLegacyId(term.semester);
  const config=selected&&semesterConfig(selected.semester,selected.studyYear);
  const options=config?.defaultExamGroup||[];
  const [exam,setExam]=useState<ExamId|null|undefined>(() => {
    const value=term.params.get("exam");
    return value==="all" ? null : options.find(id=>id===value);
  });
  const [all,setAll]=useState(false);
  const {semester}=term;
  const [focused, selectBlock]=useState(()=>registeredBlock(term.params.get("focus")));
  function setFocus(key:string, nextExam = exam) {
    const params=new URLSearchParams(window.location.search);
    const block=registeredBlock(key);
    selectBlock(block);
    if (nextExam!==undefined) params.set("exam",nextExam || "all");
    if (block) {
      params.set("focus",block.id);
      if (!publicList) {
        params.set("year",block.studyYear);
        params.set("semester",block.term);
      }
    }
    else params.delete("focus");
    window.history.replaceState(null,"",window.location.pathname+"?"+params);
  }
  const scope=exerciseExamFilter(semester,settings,exam);
  const allowed=scope&&config?.exams[scope]?.blocks;
  const blocks=semester ? downloadBlocksForSemester(semester).filter(b=>{
    const id=b.canonicalBlockId;
    return !allowed|| (!!id&&allowed.includes(id));
  }) : [];
  const publicList=anki && (!semester || all);
  const words=searchWords(query).split(" ").filter(Boolean);
  const matches=(downloads||[]).filter(item=>{
    if(!publicList && (item.semester!==semester||!blocks.some(b=>b.id===item.blockId)))return false;
    const text=searchWords([item.title,item.blockTitle,blockTitle(item.blockId),item.description,item.version].join(" "));
    return words.every(word=>text.includes(word));
  });
  const filter=!!(query||scope);
  function chooseExam(value:ExamId|null){setExam(value);setFocus("",value);}
  return <>
    <div className={styles.controls}>
      <ExerciseTerm term={term} compact/>
      <label className={styles.search}>
        <Search aria-hidden size={20}/>
        <input type="search" aria-label={title+" suchen"} name={anki?"atlas-anki-search":"atlas-summary-download-search"}
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} inputMode="search"
          value={query} onChange={e=>setQuery(e.target.value)} placeholder={title+" suchen"}/>
      </label>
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
      !downloads.length && publicList ? <p className={styles.status} role="status">Es wurden noch keine {title} veröffentlicht.</p> :
      !semester && !publicList ? <p role="status" className={styles.status}>
        {term.year?"Für dieses Studienjahr sind keine Unterlagen verfügbar. ":""}Wähle oben ein Fachsemester.</p> :
      !matches.length && (publicList || !!query.trim()) ? <div className={styles.status}>
        <p role="status">{filter?"Keine passenden "+title+".":"Für dieses Semester gibt es noch keine "+title+"."}</p>
        {filter&&<button className={styles.action} type="button" onClick={()=>{setQuery("");chooseExam(null)}}>Alle Filter löschen</button>}
        {!filter&&!anki&&<p>Wähle oben ein anderes Semester.</p>}
      </div> : <>
        <p role="status" className={styles.count}>{matches.length} {matches.length===1?"Datei":"Dateien"}</p>
        {DOWNLOAD_SEMESTERS.map(period=>{
          if (!publicList && period.id!==semester) return null;
          const items=matches.filter(d=>d.semester===period.id);
          const entries=(publicList ? downloadBlocksForSemester(period.id) : blocks).flatMap(config=>{
            const block=registeredBlock(config.id);
            if(!block)return [];
            const files=items.filter(item=>item.blockId===config.id).sort((a,b)=>b.uploadDate.localeCompare(a.uploadDate));
            if (!files.length && (publicList || query.trim())) return [];
            const status=!files.length ? "Noch keine Dateien" : files.length===1
              ? [files[0].fileName.split(".").pop()?.toUpperCase(),formatFileSize(files[0].fileSize)].filter(Boolean).join(" · ")
              : files.length+" Dateien";
            return [{block,config,files,status}];
          });
          if(!entries.length)return null;
          return <section key={period.id} aria-label={period.title}>
            {publicList&&<h2 className={styles.count}>{period.title}</h2>}
            <BlockBrowser area="files" entries={entries} selected={focused?.atlasId || ""} onSelect={setFocus}
              onLocate={block=>{
                setQuery(""); setAll(false); setExam(null);
                if(block.term===semester) setFocus(block.atlasId,null);
                else {
                  const href=blockHref("files",block);
                  window.history.replaceState(null,"",anki?href.replace("/downloads?","/downloads/anki?"):href);
                }
              }}>
              {block=>{
                const entry=entries.find(e=>e.block===block)!;
                return entry.files.length ? entry.files.map(file=>
                  <DownloadCard key={file.id} file={file} block={entry.config} showCopyright={!anki} anki={anki}/>)
                  : <p role="status" className={styles.status}>Für diesen Block gibt es noch keine {title}.</p>;
              }}
            </BlockBrowser>
          </section>;
        })}
        {anki&&<details><summary>Anki-Stapel importieren</summary><p>Öffne die geladene APKG-Datei mit Anki und bestätige dort den Import.</p></details>}
      </>}
  </>;
}
