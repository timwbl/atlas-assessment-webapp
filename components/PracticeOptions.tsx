"use client";

import { useState } from "react";
import { estimatedMinutes, practiceDepth, practiceDepths } from "@/lib/practicePool";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { TrainingChoices } from "./TrainingChoices";
import styles from "./Practice.module.css";

type Props = {
  id: string;
  title: string;
  catalogs: AssessmentSummary[];
  progress: Record<string, AssessmentProgress>;
  limit?: number;
};

export function PracticeOptions({id,title,catalogs,progress,limit=20}:Props) {
  const [depth,setDepth]=useState(practiceDepth(limit).size);
  const total=catalogs.reduce((n,c)=>n+c.questionIds.length,0);
  return <div className={styles.options}>
      <strong className={styles.depthTitle}>Prüftiefe</strong>
      <div className={styles.depth} role="group" aria-label="Prüftiefe">
        {practiceDepths.map(d=>{
          const n=Math.min(d.size,total);
          return <button type="button" key={d.size} onClick={()=>setDepth(d.size)} aria-pressed={depth===d.size}>
            <strong>{d.label}</strong><span>{n} {n===1?"Frage":"Fragen"}</span><span>ca. {estimatedMinutes(d.size,n)} Min.</span>
          </button>;
        })}
      </div>
      <p className={styles.hint}>{depth===35 ? "Prüfungsmodus mit Feedback am Schluss." : "Training mit direktem Feedback."} Du kannst den Modus wechseln. Es gibt kein Zeitlimit.</p>
      <TrainingChoices id={id} depth={depth} sources={catalogs} progress={progress} title={title}/>
  </div>;
}
