import { altfragenExams, type AltfragenExamId } from "./altfragenCatalog";
import {
  STUDY_YEARS, examsForSemester, selectedExamIds, semesterConfig, semestersForStudyYear, settingsForSemester,
  type StudySemester, type StudyYear, type UserStudySettings
} from "./studyProgram";

export type ExamTerm = {
  id: string;
  year: StudyYear;
  semester: StudySemester | null;
  label: string;
  exams: AltfragenExamId[];
};

export const examTerms: ExamTerm[] = STUDY_YEARS.flatMap<ExamTerm>(({id: year, label}) => {
  const semesters = semestersForStudyYear(year);
  if (!semesters.length) {
    const exams = altfragenExams(year);
    return [{id: year, year, semester: null, label: `${label} · ${exams.join(" / ") || "Inhalte folgen"}`, exams}];
  }
  return semesters.map(semester => {
    const name = semesterConfig(semester, year)!.label.replace("Fachsemester", "Semester");
    return {
      id: `${year}-${semester}`, year, semester,
      label: `${label} · ${name} (${semester.toUpperCase()})`,
      exams: examsForSemester(semester, year)
    };
  });
});

export function profileTerm(settings:UserStudySettings) {
  return examTerms.find(term => term.year === settings.studyYear && term.semester === settings.semester);
}

export function termSettings(settings:UserStudySettings,term:ExamTerm):UserStudySettings {
  if (term.id === profileTerm(settings)?.id) return settings;
  return term.semester ? settingsForSemester(settings,term.semester,term.year) : {
    ...settings, studyYear:term.year, semester:null, examPreparation:{mode:"semester",selectedExams:[]}
  };
}

export function profileExams(term:ExamTerm, settings:UserStudySettings) {
  const selected = selectedExamIds(settings);
  const available = selected.filter(exam => term.exams.includes(exam));
  return profileTerm(settings)?.id === term.id && available.length ? available : term.exams;
}

export function activeExam(term:ExamTerm,settings:UserStudySettings,requested?:string) {
  return term.exams.find(exam => exam===requested) || profileExams(term,settings)[0];
}

// The study windows are independent of enrolment, billing and public holiday dates.
const zurich = new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/Zurich", month:"2-digit",day:"2-digit"});
export function learningPhase(now:number):StudySemester|null {
  if (!Number.isFinite(now)) return null;
  const [day,month] = zurich.format(now).split("/").map(Number);
  if (month===12 || month===1) return "hs";
  if ((month===5 && day>=15) || month===6 || month===7) return "fs";
  return null;
}
