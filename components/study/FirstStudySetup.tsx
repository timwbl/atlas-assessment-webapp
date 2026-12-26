"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { legacySemesterId } from "@/lib/studyProgram";
import { Check } from "lucide-react";
import { AtlasDialog } from "../ui/AtlasDialog";
import { STUDY_YEARS, semesterConfig, semestersForStudyYear, settingsForSemester, semesterPeriod, type StudyYear, type StudySemester } from "@/lib/studyProgram";
import { useUserStudyContext } from "./UserStudyProvider";
import styles from "./FirstStudySetup.module.css";

export function FirstStudySetup() {
  const { settings, updateSettings, semesterAnnouncement, dismissSemesterAnnouncement, dismissOnboarding } = useUserStudyContext();
  const pathname=usePathname();
  const router=useRouter();
  const [year, setYear] = useState<StudyYear | null>(null);
  const [term, setTerm] = useState<StudySemester | null>(null);
  const semesters = semestersForStudyYear(year);
  const suggestion = semesterPeriod()?.semester;
  const available = semesters.length > 0;

  function finish() {
    if (semesterAnnouncement) dismissSemesterAnnouncement();
    dismissOnboarding();
  }

  function save() {
    if (!year || (available && !term)) return;
    if (semesterAnnouncement) dismissSemesterAnnouncement();
    updateSettings(available && term ? settingsForSemester(settings, term, year) : {
      ...settings, studyYear: year, semester: null, examPreparation: {mode: "semester", selectedExams: []}
    });
    if (pathname==="/" && (available || year==="year4")) {
      const semester=legacySemesterId(term,year);
      router.push("/assessments?year="+year+(semester?"&semester="+semester:""));
    }
  }

  return <AtlasDialog className={styles.setup} label="Dein Studienjahr" onDismiss={finish}>
    {dismiss => <>
      <header>
        <h2>Wo stehst du im Studium?</h2>
        <p>ATLAS zeigt dir passende Übungen. Du kannst deine Auswahl später ändern.</p>
      </header>
      <fieldset>
        <legend>Studienjahr</legend>
        <div className={styles.options}>
          {STUDY_YEARS.map(item =>
            <button type="button" key={item.id} aria-pressed={year === item.id}
              onClick={() => {
                if (year !== item.id) {
                  setYear(item.id);
                  setTerm(semestersForStudyYear(item.id).find(value => value === suggestion) ?? null);
                }
              }}>
              <strong>{item.label}</strong>
              {item.id==="year4" ? <small>EKP</small> : !item.available && <small>Inhalte folgen</small>}
              {year === item.id && <Check aria-hidden size={16}/>}
            </button>)}
        </div>
      </fieldset>
      {available && <fieldset>
        <legend>Semester</legend>
        <div className={styles.options}>
          {semesters.map(value => {
            const config = semesterConfig(value, year);
            return <button key={value} type="button" aria-pressed={term === value} onClick={() => setTerm(value)}>
              <strong>{config?.label}</strong><small>{config?.shortLabel}</small>
              {term === value && <Check aria-hidden size={16}/>}
            </button>;
          })}
        </div>
      </fieldset>}
      {year && !available && <p role="status">
        {year === "year4" ? "Die EKP-Übungsfragen und den Selbsttest findest du unter «Übungen». Für Altprüfungsfragen brauchst du eine separate Freigabe."
          : "Inhalte folgen. Du kannst schon jetzt die Übungen anderer Studienjahre öffnen."}
      </p>}
      {semesterAnnouncement && <aside>
        {semesterAnnouncement.closeCircle ? "Als Teil des Close Circle behältst du deinen kostenlosen Zugang." :
          semesterAnnouncement.freePlus ? "ATLAS+ ist für dich kostenlos freigeschaltet. Altfragen erfordern eine separate Freigabe." :
          "Ab 1. Februar 2027 bleiben täglich eine Übung und fünf Kurzrunden kostenlos. ATLAS+ kostet einmalig CHF 5.– pro Semester. Altfragen erfordern zusätzlich eine persönliche Freigabe."}
      </aside>}
      <div className={styles.actions}>
        <button className="btn-primary" type="button" disabled={!year || (available && !term)} onClick={save}>{pathname==="/"&&year&&(available||year==="year4")?"Zu den Übungen":"Auswahl übernehmen"}</button>
        <button className="auth-text-button" onClick={dismiss} type="button">Später einrichten</button>
      </div>
    </>}
  </AtlasDialog>;
}
