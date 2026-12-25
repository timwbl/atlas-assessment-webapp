export const reportReasons = [
  "Lösung möglicherweise falsch", "Mehrere Antworten vertretbar", "Unklare Formulierung",
  "Fehlerhafte Erklärung", "Fehlende Abbildung", "Veralteter Wissensstand"
] as const;

export type QuestionReport = {
  id: string;
  assessmentId: string;
  questionId: string;
  title: string;
  stem: string;
  optionId?:string;
  version?:string;
  reason: string;
  note: string;
  updatedAt: string;
  resolved: boolean;
};
