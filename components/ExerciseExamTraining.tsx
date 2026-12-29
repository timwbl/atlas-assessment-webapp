"use client";

import { useMemo, useState } from "react";
import { catalogInsights } from "@/lib/examInsights";
import { exerciseExamPools } from "@/lib/practicePool";
import { examLabel, type ExamId } from "@/lib/studyProgram";
import type { SemesterId } from "@/lib/summaryDownloads";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { ReadinessBreakdown, ReadinessGuide } from "./ExamProgress";
import { PracticeOptions } from "./PracticeOptions";
import styles from "./Practice.module.css";

type Props = {
  semester: SemesterId | "EKP";
  exam: ExamId | null;
  catalogs: AssessmentSummary[];
  progress: Record<string,AssessmentProgress>;
};

export function ExerciseExamTraining({semester,exam,catalogs,progress}:Props) {
  const [expanded,setExpanded]=useState("");
  const pools=useMemo(()=>exerciseExamPools(semester,exam,catalogs),[semester,exam,catalogs]);
  const rows=useMemo(()=>pools.map(pool=>({
    ...pool, data:catalogInsights(pool.sources,progress)
  })),[pools,progress]);
  if (!rows.length) return null;
  return <section className={styles.examTraining} aria-label="Kurztraining nach Prüfung">
    <h2>Kurztraining nach Prüfung</h2>
    {rows.map(({id,exam,sources,blocks,data})=>{
      const title=exam==="EKP" && sources.length===1 ? sources[0].title.replace(/^EKP · /,"") : examLabel(exam);
      const open=expanded===id;
      const session=progress[id]?.activeSession;
      const panelId="practice-"+id;
      const count=data.totals.total;
      return <div key={id} className={styles.examItem}>
        <button type="button" className={styles.examToggle} aria-expanded={open}
          aria-controls={panelId} onClick={()=>{
            setExpanded(open ? "" : id);
          }}>
          <span className={styles.examIcon}><AtlasIcon name="target" size={22}/></span>
          <span className={styles.examCopy}>
            <strong>{title}</strong>
            <span>{blocks.length>0 && <>{blocks.length===1 ? "Block" : "Blöcke"} {blocks.join(", ")} · </>}{count.toLocaleString("de-CH")} {count===1?"Frage":"Fragen"}</span>
          </span>
          <span className={styles.examIndex}>Übungs-Readiness {data.index}/100</span>
          <span className={styles.examAction}>
            {open ? "Auswahl ausblenden" : session?.questionOrder.length
              ? `Laufende Runde · ${session.currentQuestionIndex+1}/${session.questionOrder.length}`
              : "Runde wählen"}
          </span>
          <AtlasIcon name="chevronDown" size={18} className={styles.examChevron}/>
        </button>
        <div id={panelId} hidden={!open} className={styles.examBody}>
          {open && <>
            <PracticeOptions id={id} title={title} catalogs={sources} progress={progress}/>
            <details>
              <summary className="atlas-disclosure-summary">Übungs-Readiness im Detail</summary>
              <ReadinessBreakdown data={data}/>
              <ReadinessGuide data={data}/>
            </details>
          </>}
        </div>
      </div>;
    })}
  </section>;
}
