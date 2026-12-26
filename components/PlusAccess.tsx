"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
import { PLUS_START } from "@/lib/semesterBilling";
import { currentPlan, plusRequest, publishPlan, quotasChanged, type Plan } from "@/lib/plusClient";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { syncMemberSession } from "@/lib/memberSession";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT } from "@/lib/altfragenAccess";
import { AtlasPageLoading } from "./AtlasPageLoading";
import styles from "./PlusAccess.module.css";

const AltfragenPanel=dynamic(()=>import("./AltfragenAccessPanel").then(m=>m.AltfragenAccessPanel));
const FreeTraining = dynamic(() => import("./FreeTraining").then(m => m.FreeTraining), {
  loading: () => <AtlasPageLoading/>,
});
const Round=dynamic(()=>import("./DailyQuiz").then(m=>m.DailyQuiz), {loading:()=> <AtlasPageLoading/>});
const started=()=>Date.now()>=PLUS_START || process.env.NEXT_PUBLIC_ATLAS_PLUS_PREVIEW==="true";
const refresh=()=>window.dispatchEvent(new Event(quotasChanged));

export function useAccessPlan(pathname:string) {
  const [plan,setPlan]=useState<Plan>(()=>({mode:started()?"loading":"off"}));
  const serial=useRef(0);
  const verifiedOwner=useRef<string | undefined>(undefined);
  const invalidate=useCallback(()=>{ serial.current++; },[]);
  const load=useCallback(async(reset=false)=>{
    if (!started()) return;
    if (window.location.pathname==="/downloads/anki" && !getStoredSession()) return;
    if (window.location.pathname.startsWith("/auth/"))return;
    const version=++serial.current;
    const owner=getStoredSession()?.user.id;
    function update(value:Plan){
      if (serial.current!==version || getStoredSession()?.user.id!==owner) return;
      verifiedOwner.current=value.mode==="loading" || value.mode==="error" ? undefined : owner;
      publishPlan(value);
      setPlan(value);
    }
    if (reset) update({mode:"loading"});
    try {
      const membership=syncMemberSession().catch(()=>null);
      const state=await plusRequest();
      if(state.mode==="plus" || state.mode==="included") await membership;
      update(state);
    } catch (error) {
      // A background refresh must not discard an in-progress quiz on network loss.
      const offline = error instanceof TypeError || (error instanceof DOMException &&
        (error.name === "AbortError" || error.name === "TimeoutError"));
      if (!reset && offline && owner && owner===verifiedOwner.current && window.location.pathname.startsWith("/quiz/") &&
          ["free","plus","included","off"].includes(currentPlan().mode)) return;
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
    <Link prefetch={false} className="btn-primary" href="/abo">ATLAS+ · CHF 5.– pro Semester</Link>
    <small>Einmalzahlung ohne automatische Verlängerung</small>
  </section>;
}

export function AccessContent({plan,children}:{plan:Plan;children:ReactNode}) {
  const path=usePathname();
  if(path==="/abo" || path==="/downloads/anki" || path.startsWith("/settings"))return <>{children}</>;
  if(plan.mode==="loading")return <AtlasPageLoading/>;
  if(plan.mode==="error")return <main id="top" className="shell"><div className={styles.card}>
    <p>Dein Zugang konnte nicht geprüft werden.</p><button className="btn-secondary" onClick={refresh}>Erneut versuchen</button></div></main>;
  const alt=path==="/altfragen" || path.startsWith("/altfragen/");
  if(plan.mode==="plus" && !plan.approved && alt)return <main id="top" className="shell"><AltfragenPanel approvalOnly onUnlocked={refresh}/></main>;
  if(plan.mode!=="free")return <>{children}</>;
  if(alt || /^\/quiz\/(block|exam)-readiness(?:%3A|:)/i.test(path) || path.startsWith("/blocks/") || path.startsWith("/progress/"))return <main id="top" className="shell atlas-subpage-shell">
    <PlusCard alt={alt}/><Link prefetch={false} className="learn-link" href="/train">Zum kostenlosen Training</Link></main>;
  if(path==="/train")return <FreeTraining plan={plan} PlusCard={PlusCard}/>;
  if(path.startsWith("/assessment/") || path.startsWith("/quiz/")){
    const id=decodeURIComponent(path.split("/")[2]);
    if(id.startsWith("atlas_day_") && path.startsWith("/quiz/"))return <Round key={id} id={id}/>;
    return <FreeTraining key={id} plan={plan} selectedId={id} PlusCard={PlusCard}/>;
  }
  return <>{children}</>;
}
