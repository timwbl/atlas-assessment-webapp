import { useState, useRef, type ComponentType } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { plusRequest, quotasChanged, type Plan } from "@/lib/plusClient";
import { AtlasPageLoading } from "./AtlasPageLoading";
import styles from "./PlusAccess.module.css";
import { isEkpSelfTest, isEkpPractice } from "@/lib/ekpAltfragen";
import { dailyTrainingScope, isAltfragenValue, isThreeDContent } from "@/lib/studyProgram";
import { formatBlockLabel } from "@/lib/blockLabels";
import { useMobileLearningData } from "./mobile/useMobileLearningData";
import { CloseRoundButton } from "./CloseRoundButton";
import { AtlasDropdown } from "./ui/AtlasDropdown";
type FreePlan=Extract<Plan,{mode:"free"}>;
const refresh=()=>window.dispatchEvent(new Event(quotasChanged));

function blockName(id:string,block:string) {
  if(isEkpSelfTest(id))return "4. Studienjahr · EKP · Selbsttest";
  if(isEkpPractice(id))return "4. Studienjahr · EKP · Übungsfragen";
  return formatBlockLabel(block);
}

export function FreeTraining({plan,selectedId,PlusCard}:{
  plan: FreePlan;
  selectedId?: string;
  PlusCard: ComponentType<{alt?: boolean}>;
}) {
  const {allAssessments,assessments,progress,loading,error,ekpFailed,stale,catalogsPending}=useMobileLearningData({includeEkp:isEkpSelfTest(selectedId) ? true : undefined});
  const router=useRouter();
  const [block,setBlock]=useState("");
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState("");
  const pending=useRef({selection:"",attempt:""});
  const normal=plan.rounds.find(r=>r.kind==="practice");
  const short=plan.rounds.filter(r=>r.kind==="short");
  const exercise=allAssessments.find(a=>a.id===normal?.target);
  const selected=allAssessments.find(a=>a.id===selectedId);
  const blocks = new Map<string,{value:string;label:string;count:number}>();
  for(const a of assessments){
    const id=dailyTrainingScope(a);
    if(!id || isAltfragenValue(a.block) || isThreeDContent(a) || /prüfungssimulation|pruefungssimulation/i.test(a.title+" "+a.block))continue;
    const row=blocks.get(id) || {value:id,label:blockName(id,a.block),count:0};
    row.count+=a.questionCount;
    blocks.set(id,row);
  }
  const choices=Array.from(blocks.values()).filter(b=>b.count>=5).sort((a,b)=>a.label.localeCompare(b.label,"de",{numeric:true}));
  const current=choices.find(c=>c.value===block) || choices[0];
  async function start(kind:"practice"|"short",target:string) {
    if(busy)return;
    setBusy(true);
    setProblem("");
    try {
      const selection=kind+":"+target;
      if(pending.current.selection!==selection)pending.current={selection,attempt:crypto.randomUUID()};
      const result=await plusRequest({kind,target,attempt:pending.current.attempt});
      if(!result.id)throw new Error("Bitte aktualisiere die Seite.");
      router.push("/quiz/"+result.id);
    } catch(err){
      setProblem(err instanceof Error ? err.message : "Runde konnte nicht gestartet werden.");
      refresh();
      setBusy(false);
    }
  }
  if(loading || (selectedId && !selected && catalogsPending))return <AtlasPageLoading/>;
  if (error || (ekpFailed && isEkpSelfTest(selectedId)) || (stale && selectedId && !selected)) {
    return <main id="top" className="shell atlas-subpage-shell">
      <h1>Training konnte nicht geladen werden</h1>
      <p role="alert">Prüfe deine Verbindung. Es wurde keine Runde gestartet.</p>
      <button type="button" className="btn-secondary" onClick={()=>window.location.reload()}>Erneut versuchen</button>
    </main>;
  }
  if (selectedId && !selected && !selectedId.startsWith("altfragen") && !selectedId.startsWith("atlas_day_")) {
    return <main id="top" className="shell atlas-subpage-shell"><h1>Übung nicht gefunden</h1>
      <Link prefetch={false} className="learn-link" href="/assessments">Andere Vorlesung wählen</Link></main>;
  }
  if(selectedId && (!selected || isAltfragenValue(selected.block) || isThreeDContent(selected) ||
      /prüfungssimulation|pruefungssimulation/i.test(selected.title+" "+selected.block)))
    return <main id="top" className="shell atlas-subpage-shell"><PlusCard alt={!!selected && isAltfragenValue(selected.block) || (!isEkpSelfTest(selectedId) && selectedId.startsWith("altfragen"))}/></main>;
  return <main className={`shell atlas-subpage-shell ${styles.page}`} id="top">
    <h1>{selected?.title || "Trainieren"}</h1>
    {stale && <p role="status">Gespeicherte Übersicht. Für den Start brauchst du eine Verbindung.</p>}
    <p>Deine kostenlosen Runden werden täglich um Mitternacht Schweizer Zeit erneuert.</p>
    <section className={styles.card}>
      <h2>Übungsrunde <small>{normal ? "0" : "1"} von 1 übrig</small></h2>
      {normal ? normal.finished || progress[normal.id]?.attempts.length ? <p>Du hast deine heutige Übungsrunde abgeschlossen.</p> :
        progress[normal.id]?.activeSessionClearedAt ? <p>Du hast die heutige Übungsrunde ohne Wertung geschlossen.</p> :
        <div className={styles.round}>
          <Link prefetch={false} className="btn-primary" href={`/quiz/${normal.id}`}>Heutige Übung fortsetzen</Link>
          <CloseRoundButton id={normal.id} title={exercise?.title || "Heutige Übung"} session={progress[normal.id]?.activeSession}/>
        </div> :
        selected ? <><p>{isEkpPractice(selected.id)
            ? "Zufallsauswahl aus " + selected.questionCount + " Fragen mit direktem Feedback."
            : selected.questionCount + " Fragen mit direktem Feedback."} Erst der Start zählt als deine heutige Runde.</p>
          <button disabled={busy} className="btn-primary" onClick={()=>start("practice",selected.id)}>Übungsrunde starten</button></> :
          <Link prefetch={false} href="/assessments" className="btn-secondary">Übung frei wählen</Link>}
    </section>
    {!selectedId && <section className={styles.card}>
      <h2>Kurzrunden <small>{5-short.length} von 5 übrig</small></h2>
      <p>Je fünf zufällige Fragen aus dem gewählten Block. Bereits gestartete Runden kannst du heute kostenlos fortsetzen.</p>
      {short.map((row,index)=>{
        if (row.finished || progress[row.id]?.activeSessionClearedAt) return null;
        const label = "Runde " + (index+1) + " · " + (blocks.get(row.target)?.label || row.target);
        return <div className={styles.round} key={row.id}>
          <Link prefetch={false} className="learn-link" href={`/quiz/${row.id}`}>{label} fortsetzen</Link>
          <CloseRoundButton id={row.id} title={label} session={progress[row.id]?.activeSession}/>
        </div>;
      })}
      {short.length<5 && (current ? <>
        <AtlasDropdown ariaLabel="Bereich für die Kurzrunde" value={current.value} options={choices} onChange={setBlock}/>
        <button className="btn-primary" disabled={busy} onClick={()=>start("short",current.value)}>5 zufällige Fragen starten</button>
      </> : <p>Für diese Auswahl ist noch kein Block mit fünf Fragen verfügbar.</p>)}
    </section>}
    {selectedId && <Link prefetch={false} className="learn-link" href="/train">Zu den Kurzrunden</Link>}
    {problem && <p role="alert">{problem}</p>}
    <PlusCard/>
  </main>;
}
