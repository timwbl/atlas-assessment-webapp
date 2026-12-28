import type { Assessment } from "./types";
import { collectAssessmentTags } from "./assessmentValidator";

export type StudyMenu = Omit<Assessment, "questions"> & {
  questionIds: string[];
  typeA: number;
  kprim: number;
  tags: string[];
};

export type LectureIdentity = Pick<Assessment, "id" | "block" | "lectureCode" | "title">;

export function toStudyMenu(item: Assessment): StudyMenu {
  const {
    id,
    title,
    block,
    lectureCode,
    subject,
    contentVersion,
    quiz,
    active,
    sourceSummary,
    sourceCitation,
    scopeNote,
    learningObjectives,
    questions,
  } = item;
  return {
    id,
    title,
    block,
    lectureCode,
    ...(block === "Psychologie" ? (item.psychology ? { psychology:item.psychology } : {}) : {subject}),
    contentVersion,
    quiz,
    active,
    sourceSummary,
    sourceCitation,
    scopeNote,
    learningObjectives,
    questionIds: questions.map((question) => question.id),
    typeA: questions.filter((question) => question.type === "A").length,
    kprim: questions.filter((question) => question.type === "KPRIM").length,
    tags: collectAssessmentTags(item),
  };
}

export function isStudyMenu(value: unknown, id: string): value is StudyMenu {
  if (!value || typeof value !== "object" || "questions" in value) return false;
  const m = value as StudyMenu;
  const string = (s: unknown) => typeof s === "string";
  return (
    m.id === id &&
    string(m.title) &&
    string(m.block) &&
    string(m.lectureCode) &&
    string(m.sourceSummary) &&
    [m.scopeNote, m.sourceCitation, m.contentVersion].every((v) => v === undefined || string(v)) &&
    (m.active === undefined || typeof m.active === "boolean") &&
    Array.isArray(m.tags) &&
    m.tags.every(string) &&
    Array.isArray(m.learningObjectives) &&
    m.learningObjectives.every((o) => o && string(o.id) && string(o.text)) &&
    Array.isArray(m.questionIds) &&
    m.questionIds.every((v) => string(v) && v.length > 0) &&
    m.questionIds.length === new Set(m.questionIds).size &&
    [m.typeA, m.kprim].every((n) => Number.isInteger(n) && n >= 0) &&
    m.typeA + m.kprim === m.questionIds.length &&
    (!m.quiz || (string(m.quiz.mode) && string(m.quiz.feedback) && Number.isFinite(m.quiz.limit)))
  );
}
