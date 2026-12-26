"use client";

import { useEffect, useState } from "react";
import { AtlasDropdown } from "../ui/AtlasDropdown";
import {
  STUDY_YEARS,
  examsForSemester,
  examLabel,
  semesterConfig,
  semestersForStudyYear,
  type ExamId,
  type StudySemester,
  type StudyYear,
  type UserStudySettings
} from "@/lib/studyProgram";
import { useUserStudyContext } from "./UserStudyProvider";

export function StudyProfileSettings({
  showHeader = true,
  title = "Lernprofil",
  description = "ATLAS zeigt dir bevorzugt die Inhalte, die zu deiner aktuellen Lernphase passen.",
  onDone,
  submitLabel = "Einstellungen speichern"
}: {
  showHeader?: boolean;
  title?: string;
  description?: string;
  onDone?: () => void;
  submitLabel?: string;
}) {
  const { settings, updateSettings, isAdmin } = useUserStudyContext();
  const [draft, setDraft] = useState<UserStudySettings>(settings);

  useEffect(() => setDraft(settings), [settings]);

  function setYear(studyYear: StudyYear | null) {
    setDraft({
      ...draft,
      studyYear,
      semester: null,
      examPreparation: { mode: "semester", selectedExams: [] }
    });
  }

  function setSemester(semester: StudySemester) {
    const studyYear = draft.studyYear || "year1";
    setDraft({
      ...draft,
      studyYear,
      semester,
      examPreparation: {
        mode: "semester",
        selectedExams: examsForSemester(semester, studyYear)
      }
    });
  }

  function setExam(exam: ExamId | "all") {
    if (!draft.semester) return;
    setDraft({
      ...draft,
      examPreparation: exam === "all"
        ? { mode: "semester", selectedExams: examsForSemester(draft.semester, draft.studyYear) }
        : { mode: "singleExam", selectedExams: [exam] }
    });
  }

  const semester = semesterConfig(draft.semester, draft.studyYear);
  const selectedExam = draft.examPreparation.mode === "singleExam"
    ? draft.examPreparation.selectedExams[0]
    : "all";

  if (isAdmin) {
    return (
      <div className="study-profile-editor">
        <h2>ADMIN · Alle Studienjahre</h2>
        <p>Dein Admin-Profil zeigt alle verfügbaren Studienjahre, Fachsemester und Prüfungen. Du kannst die Inhalte direkt im jeweiligen Bereich auswählen.</p>
        {onDone && <button className="btn-primary" onClick={onDone} type="button">Schliessen</button>}
      </div>
    );
  }

  return (
    <div className="study-profile-editor">
      {showHeader && (
        <div>
          <p className="eyebrow">Profileinstellungen</p>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      )}

      <label className="study-field">
        <span>Studienjahr</span>
        <AtlasDropdown
          ariaLabel="Studienjahr auswählen"
          value={draft.studyYear || ""}
          onChange={(value) => setYear((value || null) as StudyYear | null)}
          options={[
            { value: "", label: "Noch nicht festgelegt" },
            ...STUDY_YEARS.map((year) => ({
              value: year.id,
              label: `${year.label}${year.available ? "" : " · Inhalte folgen"}`
            }))
          ]}
        />
      </label>

      {draft.studyYear && semestersForStudyYear(draft.studyYear).length > 0 && (
        <>
          <fieldset className="study-field">
            <legend>Fachsemester / Lernphase</legend>
            <div className="study-choice-grid">
              {semestersForStudyYear(draft.studyYear).map((value) => {
                const config = semesterConfig(value, draft.studyYear);
                return (
                  <button
                    className={draft.semester === value ? "study-choice is-active" : "study-choice"}
                    key={value}
                    onClick={() => setSemester(value)}
                    type="button"
                  >
                    <strong>{config?.label}</strong>
                    <span>{config?.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {semester && (
            <fieldset className="study-field">
              <legend>Prüfungsvorbereitung</legend>
              <div className="study-filter-chips">
                <button
                  className={selectedExam === "all" ? "is-active" : ""}
                  onClick={() => setExam("all")}
                  type="button"
                >
                  Alle
                </button>
                {semester.defaultExamGroup.map((exam) => (
                  <button
                    className={selectedExam === exam ? "is-active" : ""}
                    key={exam}
                    onClick={() => setExam(exam)}
                    type="button"
                  >
                    {examLabel(exam)}
                  </button>
                ))}
              </div>
              <p className="study-field-note">
                „Alle“ verbindet die Prüfungen pro Fachsemester. Einzelne eMCs wirken nur als Inhaltsfilter.
              </p>
            </fieldset>
          )}
        </>
      )}

      {draft.studyYear && semestersForStudyYear(draft.studyYear).length === 0 && (
        <div className="study-placeholder" role="status">
          <strong>{STUDY_YEARS.find((year) => year.id === draft.studyYear)?.label}</strong>
          <span>{draft.studyYear==="year4" ? "EKP · Übungsfragen und Selbsttest unter «Übungen». Altprüfungsfragen benötigen eine separate Freigabe."
            : "Inhalte folgen. Die Übungen der anderen Studienjahre bleiben erreichbar."}</span>
        </div>
      )}

      <button
        className="btn-primary study-save-button"
        onClick={() => {
          updateSettings(draft);
          onDone?.();
        }}
        type="button"
      >
        {submitLabel}
      </button>
    </div>
  );
}
