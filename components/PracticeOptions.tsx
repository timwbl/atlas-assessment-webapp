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
  const [mode,setMode]=useState<"training"|"exam">(limit===35?"exam":"training");
  const total=catalogs.reduce((n,c)=>n+c.questionIds.length,0);
  return <div className={styles.options}>
      <strong className={styles.depthTitle}>Anzahl Fragen</strong>
      <div className={styles.depth} role="group" aria-label="Anzahl Fragen">
        {practiceDepths.filter((d,i,all)=>!i || total>all[i-1].size).map(d=>{
          const n=Math.min(d.size,total);
          return <button type="button" key={d.size} onClick={()=>setDepth(d.size)} aria-pressed={Math.min(depth,total)===n}>
            <strong>{n} {n===1?"Frage":"Fragen"}</strong><span>ca. {estimatedMinutes(d.size,n)} Min.</span>
          </button>;
        })}
      </div>
      <div className={styles.depth} role="group" aria-label="Zeitpunkt der Rückmeldung">
        <button type="button" aria-pressed={mode==="training"} onClick={()=>setMode("training")}>
          <strong>Training</strong><span>Feedback pro Frage</span>
        </button>
        <button type="button" aria-pressed={mode==="exam"} onClick={()=>setMode("exam")}>
          <strong>Prüfung</strong><span>Auswertung am Schluss</span>
        </button>
      </div>
      <p className={styles.hint}>Ohne Zeitlimit. Die Auswahl zeigt dir, wie viele Fragen verfügbar sind.</p>
      <TrainingChoices mode={mode} id={id} depth={depth} sources={catalogs} progress={progress} title={title}/>
  </div>;
}
