"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { DOWNLOAD_SEMESTERS, type SemesterId } from "@/lib/summaryDownloads";
import { STUDY_YEARS, legacySemesterId, studyProfileForLegacyId, type StudyYear } from "@/lib/studyProgram";
import { clearAssessmentLibrarySelection } from "@/lib/librarySelection";
import { useUserStudyContext } from "./study/UserStudyProvider";
import styles from "./ExerciseTerm.module.css";

// An explicit library selection follows navigation without changing the study profile.
export function useExerciseTerm() {
  const {settings} = useUserStudyContext();
  const params = useSearchParams();
  const explicit = STUDY_YEARS.find(item=>item.id===params.get("year"))?.id;
  const year = explicit || settings.studyYear;
  const options = DOWNLOAD_SEMESTERS.filter(item=>studyProfileForLegacyId(item.id)?.studyYear===year);
  const preferred = year===settings.studyYear ? legacySemesterId(settings.semester,year) : null;
  const semester: SemesterId | "" = options.find(item=>item.id===params.get("semester"))?.id || preferred || "";
  function select(value:StudyYear, term?:SemesterId) {
    const url = new URL(window.location.href);
    url.searchParams.set("year",value);
    if (term) url.searchParams.set("semester",term);
    else url.searchParams.delete("semester");
    clearAssessmentLibrarySelection();
    window.history.replaceState(null,"",url);
  }
  return {year,semester,options,select} as const;
}

export function ExerciseTerm({term,children}:{term:ReturnType<typeof useExerciseTerm>;children?:ReactNode}) {
  const {year,semester,options,select}=term;
  return <>
    <section className={styles.panel} aria-label="Übungen auswählen">
      <div className={styles.field} role="group" aria-label="Studienjahr">
        <span>Studienjahr</span>
        <div className={styles.segment}>
          {STUDY_YEARS.map((item,i)=><button key={item.id} aria-label={item.label} type="button"
            aria-pressed={year===item.id} onClick={()=>{if(year!==item.id) select(item.id);}}>
            {i+1}. <span>Studienjahr</span><b>Jahr</b>
          </button>)}
        </div>
      </div>
      {year && year!=="year3" && <div className={styles.field} role="group" aria-label="Fachsemester">
        <span>Fachsemester</span>
        {year==="year4" ? <strong className={styles.only}>EKP</strong> :
          <div className={styles.segment}>
            {options.map(item=><button key={item.id} type="button" aria-pressed={semester===item.id}
              onClick={()=>{if(semester!==item.id) select(year,item.id);}}>{item.title}</button>)}
          </div>}
      </div>}
      {semester && children && <div className={styles.field}><span>Prüfung</span>{children}</div>}
    </section>
    {year==="year3" && <section className={styles.empty} role="status">
      <div className="eyebrow">3. Studienjahr</div><h2>Inhalte folgen</h2>
    </section>}
    {!semester && year!=="year3" && year!=="year4" &&
      <p className={styles.prompt}>Wähle {year ? "ein Fachsemester" : "ein Studienjahr"}, um die Übungen zu sehen.</p>}
  </>;
}

export function ExerciseCatalogSection({semester,title,count,children}:{
  semester:string; title:string; count:string; children:ReactNode;
}) {
  return <section className="library-block-showcase" aria-label={title}>
    <div className="library-section-head">
      <div>
        <div className="eyebrow">{semester}</div>
        <h2>{title}</h2>
      </div>
      <span className="pill">{count}</span>
    </div>
    <div className="catalog-card-grid">{children}</div>
  </section>;
}
