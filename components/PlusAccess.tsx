"use client";

import { isEkpSelfTest } from "@/lib/ekpAltfragen";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
import { PLUS_START } from "@/lib/semesterBilling";
import { currentPlan, plusRequest, publishPlan, quotasChanged, type Plan } from "@/lib/plusClient";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { syncMemberSession } from "@/lib/memberSession";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT } from "@/lib/altfragenAccess";
import { dailyTrainingScope, isAltfragenValue, isThreeDContent } from "@/lib/studyProgram";
import { formatBlockLabel } from "@/lib/blockLabels";
import { useMobileLearningData } from "./mobile/useMobileLearningData";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { AtlasPageLoading } from "./AtlasPageLoading";
import styles from "./PlusAccess.module.css";

const AltfragenPanel=dynamic(()=>import("./AltfragenAccessPanel").then(m=>m.AltfragenAccessPanel));
const Round=dynamic(()=>import("./DailyQuiz").then(m=>m.DailyQuiz), {loading:()=> <AtlasPageLoading/>});
const started=()=>Date.now()>=PLUS_START || process.env.NEXT_PUBLIC_ATLAS_PLUS_PREVIEW==="true";
const refresh=()=>window.dispatchEvent(new Event(quotasChanged));
type FreePlan=Extract<Plan,{mode:"free"}>;

export function useAccessPlan(pathname:string) {
  const [plan,setPlan]=useState<Plan>(()=>({mode:started()?"loading":"off"}));
  const serial=useRef(0);
  const invalidate=useCallback(()=>{ serial.current++; },[]);
  const load=useCallback(async(reset=false)=>{
    if (!started()) return;
    const version=++serial.current;
    const owner=getStoredSession()?.user.id;
    function update(value:Plan){
      if (serial.current!==version || getStoredSession()?.user.id!==owner) return;
      publishPlan(value);
      setPlan(value);
    }
    if (reset) update({mode:"loading"});
    try {
      const state=await plusRequest();
      if(state.mode==="plus" || state.mode==="included") await syncMemberSession();
      update(state);
    } catch {
      // A background refresh must not discard an in-progress quiz on network loss.
      if (!reset && window.location.pathname.startsWith("/quiz/") &&
          ["free","plus","included"].includes(currentPlan().mode)) return;
      update({mode:"error"});
    }
  },[]);
  useEffect(()=>{
    if (!["/datenschutz","/nutzungsbedingungen","/maintenance"].includes(pathname)) void load();
    const reload=()=>void load();
    const changeUser=()=>void load(true);
    const timer=window.setInterval(()=>{ if (!document.hidden) reload(); },60000);
    window.addEventListener("focus",reload);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,changeUser);
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,reload);
    window.addEventListener(quotasChanged,reload);
    return ()=>{
      invalidate();
      clearInterval(timer);
      window.removeEventListener("focus",reload);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,changeUser);
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,reload);
      window.removeEventListener(quotasChanged,reload);
    };
  },[invalidate,load,pathname]);
  return plan;
}

export function PlanLock() {
  return <LockKeyhole size={15} aria-label="Gesperrt" className={styles.lock}/>;
}

function PlusCard({alt=false}:{alt?:boolean}) {
  return <section className={styles.card}>
    <h2><PlanLock/>{alt?"Altfragen":"ATLAS+"}</h2>
    <p>{alt ? "Du brauchst einen gültigen ATLAS+-Zugang und die persönliche Freigabe durch die Administration. Eine Zahlung allein schaltet keine Altfragen frei." :
      "Unbegrenzt üben, Prüfungen simulieren und Schwachstellen gezielt wiederholen. Für Altfragen brauchst du zusätzlich die persönliche Freigabe."}</p>
    <Link className="btn-primary" href="/abo">ATLAS+ · CHF 5.– pro Semester</Link>
    <small>Einmalzahlung ohne automatische Verlängerung</small>
  </section>;
}

export function AccessContent({plan,children}:{plan:Plan;children:ReactNode}) {
  const path=usePathname();
  if(path==="/abo" || path.startsWith("/settings"))return <>{children}</>;
  if(plan.mode==="loading")return <AtlasPageLoading/>;
  if(plan.mode==="error")return <main className="shell"><div className={styles.card}>
    <p>Dein Zugang konnte nicht geprüft werden.</p><button className="btn-secondary" onClick={refresh}>Erneut versuchen</button></div></main>;
  const alt=path==="/altfragen" || path.startsWith("/altfragen/");
  if(plan.mode==="plus" && !plan.approved && alt)return <main className="shell"><AltfragenPanel approvalOnly onUnlocked={refresh}/></main>;
  if(plan.mode!=="free")return <>{children}</>;
  if(alt || /^\/quiz\/(block|exam)-readiness(?:%3A|:)/i.test(path) || path.startsWith("/blocks/") || path.startsWith("/progress/"))return <main className="shell atlas-subpage-shell">
    <PlusCard alt={alt}/><Link className="learn-link" href="/train">Zum kostenlosen Training</Link></main>;
  if(path==="/train")return <FreeTraining plan={plan}/>;
  if(path.startsWith("/assessment/") || path.startsWith("/quiz/")){
    const id=decodeURIComponent(path.split("/")[2]);
    if(id.startsWith("atlas_day_") && path.startsWith("/quiz/"))return <Round key={id} id={id}/>;
    return <FreeTraining key={id} plan={plan} selectedId={id}/>;
  }
  return <>{children}</>;
}

function blockName(id:string,block:string) {
  if(isEkpSelfTest(id))return "4. Studienjahr · EKP";
  return `${id.startsWith("j2-")?"2.":"1."} Studienjahr · ${formatBlockLabel(block)}`;
}

function FreeTraining({plan,selectedId}:{plan:FreePlan;selectedId?:string}) {
  const {allAssessments,assessments,loading,error}=useMobileLearningData({includeEkp:isEkpSelfTest(selectedId) ? true : undefined});
  const router=useRouter();
  const [block,setBlock]=useState("");
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState("");
  const pending=useRef({selection:"",attempt:""});
  const normal=plan.rounds.find(r=>r.kind==="practice");
  const short=plan.rounds.filter(r=>r.kind==="short");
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
  if(loading)return <AtlasPageLoading/>;
  if(selectedId && (!selected || isAltfragenValue(selected.block) || isThreeDContent(selected) ||
      /prüfungssimulation|pruefungssimulation/i.test(selected.title+" "+selected.block)))
    return <main className="shell atlas-subpage-shell"><PlusCard alt={!!selected && isAltfragenValue(selected.block) || (!isEkpSelfTest(selectedId) && selectedId.startsWith("altfragen"))}/></main>;
  return <main className={`shell atlas-subpage-shell ${styles.page}`} id="top">
    <h1>{selected?.title || "Trainieren"}</h1>
    <p>Deine kostenlosen Runden werden täglich um Mitternacht Schweizer Zeit erneuert.</p>
    <section className={styles.card}>
      <h2>Übungsrunde <small>{normal ? "0" : "1"} von 1 übrig</small></h2>
      {normal ? normal.finished ? <p>Du hast deine heutige Übungsrunde abgeschlossen.</p> :
        <Link className="btn-primary" href={`/quiz/${normal.id}`}>Heutige Übung fortsetzen</Link> :
        selected ? <><p>{selected.questionCount} Fragen mit direktem Feedback. Erst der Start zählt als deine heutige Runde.</p>
          <button disabled={busy} className="btn-primary" onClick={()=>start("practice",selected.id)}>Übungsrunde starten</button></> :
          <Link href="/assessments" className="btn-secondary">Übung frei wählen</Link>}
    </section>
    {!selectedId && <section className={styles.card}>
      <h2>Kurzrunden <small>{5-short.length} von 5 übrig</small></h2>
      <p>Je fünf zufällige Fragen aus dem gewählten Block. Bereits gestartete Runden kannst du heute kostenlos fortsetzen.</p>
      {short.filter(row=>!row.finished).map(row=><Link className="learn-link" key={row.id} href={`/quiz/${row.id}`}>
        Runde {short.indexOf(row)+1} · {blocks.get(row.target)?.label || row.target} fortsetzen</Link>)}
      {short.length<5 && (current ? <>
        <AtlasDropdown ariaLabel="Bereich für die Kurzrunde" value={current.value} options={choices} onChange={setBlock}/>
        <button className="btn-primary" disabled={busy} onClick={()=>start("short",current.value)}>5 zufällige Fragen starten</button>
      </> : <p>Für diese Auswahl ist noch kein Block mit fünf Fragen verfügbar.</p>)}
    </section>}
    {selectedId && <Link className="learn-link" href="/train">Zu den Kurzrunden</Link>}
    {(problem || error) && <p role="alert">{problem || error}</p>}
    <PlusCard/>
  </main>;
}
