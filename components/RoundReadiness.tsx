"use client";

import { Pending } from "@/components/ui/Pending";
import type { ReadinessImpact } from "@/lib/readinessImpact";
import { examLabel } from "@/lib/studyProgram";
import { ReadinessRing } from "./ReadinessRing";
import styles from "./RoundReadiness.module.css";

function progressLine({firstSeen,before,after}:ReadinessImpact) {
  if (before<90 && after>=90) return "Gold erreicht";
  if (firstSeen>0) return `${firstSeen} ${firstSeen===1 ? "Frage" : "Fragen"} erstmals beantwortet`;
  if (after===100) return "Höchstwert erreicht";
  return null;
}

export function RoundReadiness({value}:{value:ReadinessImpact | "loading" | null}) {
  if (value==="loading") return <section className={styles.review} aria-busy="true">
    <Pending shape="review" label="Readiness vor und nach der Runde vergleichen"/>
    <div className={styles.copy}><h2>Prüfungsfortschritt</h2></div>
  </section>;
  if (!value) return <div role="status" className={styles.status}>Der Prüfungsfortschritt konnte gerade nicht verglichen werden.</div>;
  const {before,after,exam,split,pastOnly}=value;
  const delta=after-before;
  const change=delta===0 ? "Unverändert" :
    `${delta>0 ? "+" : "−"}${Math.abs(delta)} ${Math.abs(delta)===1 ? "Punkt" : "Punkte"}`;
  const title=examLabel(exam)+" · "+(split ? "Gesamt-Readiness" : pastOnly ? "Altfragen-Readiness" : "Übungs-Readiness");
  const note=progressLine(value);
  return <section className={styles.review} aria-label={title} data-gold={after>=90}>
    <ReadinessRing size="review" before={before} score={after} label={`Readiness nach der Runde ${after} von 100`}/>
    <div className={styles.copy}>
      <h2>{title}</h2>
      <div className={styles.change} data-direction={delta>0 ? "up" : delta<0 ? "down" : "same"}>
        {change}
      </div>
      <div className={styles.route}>Vorher <b>{before}</b> <span aria-hidden="true">→</span> Jetzt <b>{after}</b></div>
    </div>
    {note && <p className={styles.note}>{note}</p>}
  </section>;
}
