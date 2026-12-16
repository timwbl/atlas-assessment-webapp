"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { currentPlan } from "@/lib/plusClient";
import { ekpCatalog } from "@/lib/ekpAltfragen";
import { ROUND_SIZE } from "@/lib/altfragenCatalog";
import { canAccessAltfragen, ALTFRAGEN_ACCESS_CHANGED_EVENT } from "@/lib/altfragenAccess";
import { AUTH_SESSION_CHANGED_EVENT } from "@/lib/supabaseClient";
import type { AssessmentSummary, AssessmentProgress } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { TrainingChoices } from "./TrainingChoices";
import { useEkpSelfTest } from "./useEkpSelfTest";
import styles from "./ExerciseTerm.module.css";

export function EkpCatalogCard({assessment,progress}:{assessment:AssessmentSummary;progress?:AssessmentProgress}) {
  const ekp = ekpCatalog(assessment.id);
  if (!ekp) return null;
  const seen = assessment.questionIds.filter(id => (progress?.questionStats?.[id]?.seen ?? 0) > 0).length;
  const percent = assessment.questionCount ? Math.round((seen / assessment.questionCount) * 100) : 0;
  const href = "/assessment/"+assessment.id+(ekp.tag==="Altfrage" ? "?origin=altfragen" : "");
  const past = ekp.tag === "Altfrage";
  const title = past ? "Altprüfungsfragen" : "Selbsttestfragen";
  const heading = `catalog-${assessment.id}`;
  return (
    <article className="ekp-catalog" data-source={ekp.tag} aria-labelledby={heading}>
      <Link href={href} prefetch={false} className="ekp-catalog-link">
        <span className="ekp-catalog-icon"><AtlasIcon name={past ? "archive" : "clipboard"} size={23} /></span>
        <h3 id={heading}>{title}</h3>
        <span className="ekp-catalog-open"><span>Öffnen</span><AtlasIcon name="arrowRight" size={17} /></span>
        <div className="ekp-catalog-count">
          <span>{seen} von {assessment.questionCount} Fragen gesehen</span>
          <strong>{percent} %</strong>
        </div>
        <div className="altfragen-practice-progress" aria-hidden="true">
          <span style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
      </Link>
      {currentPlan().mode!=="free" && assessment.questionCount >= ROUND_SIZE && (
        <TrainingChoices id={assessment.id} progress={{ [assessment.id]: progress }} sources={[assessment]}
          title={title} altfragen={past} catalogLabel={past ? "Altprüfung" : "Selbsttest"} />
      )}
    </article>
  );
}

export function EkpExercises({progress}:{progress:Record<string,AssessmentProgress>}) {
  const {self,loading,retry}=useEkpSelfTest(true);
  const [approved,setApproved]=useState<boolean>();
  useEffect(()=>{
    let version=0;
    function sync() {
      const current=++version;
      setApproved(undefined);
      void canAccessAltfragen().catch(()=>false).then(ok=>{if(version===current)setApproved(ok);});
    }
    sync();
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,sync);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,sync);
    return ()=>{
      version++;
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,sync);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,sync);
    };
  },[]);
  return <section aria-label="EKP">
    <div className="ekp-catalog-grid">
      {self ? <EkpCatalogCard assessment={self} progress={progress[self.id]}/> :
        loading ? <p role="status">Selbsttestfragen werden geladen …</p> :
        <div role="alert">Die Selbsttestfragen sind gerade nicht verfügbar.{" "}
          <button type="button" className="learn-link" onClick={retry}>Erneut versuchen</button></div>}
    </div>
    <Link className={styles.locked} href="/altfragen?year=year4&exam=EKP" prefetch={false}>
      {approved===false ? <LockKeyhole size={21}/> : <AtlasIcon name="archive" size={22}/>}
      <span><strong>Altprüfungsfragen</strong>
        <small>{approved===undefined ? "Zugang wird geprüft …" : approved ? "Freigeschaltet · Zu den Altfragen" :
          currentPlan().mode==="free" ? "ATLAS+ und persönliche Freigabe erforderlich" : "Persönliche Freigabe erforderlich"}</small>
      </span>
      <AtlasIcon name="chevronRight" size={18}/>
    </Link>
    {currentPlan().mode!=="free" && <Link className="learn-link" href="/progress/exams?term=year4&exam=EKP">
      EKP-Readiness ansehen <AtlasIcon name="chevronRight" size={16}/></Link>}
  </section>;
}
