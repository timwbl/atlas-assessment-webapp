import type { Assessment, AssessmentQuestion } from "./types";

// Migrated catalogues carry a citation and a scope note. Only legacy
// learner-facing descriptions belong here, never an editing report from IDB.
const internal = /\.(?:pdf|docx?|pptx?|srt|vtt|json)\b|(?:untertitel|redaktionell|einzeln gelesen|einschliesslich nichtfachlich|schlüssel erhalten|revision vom|distraktoren|einzelprüfung|vollständiger text aller|bearbeitungsstand|nicht empirisch kalibriert|alle \d+ folientexte|einzeln geprüft)/iu;
export function learningDescription(a: Pick<Assessment,"sourceSummary"> & Partial<Pick<Assessment,"id"|"sourceCitation">>) {
  if (!a.sourceCitation && /^assessment_j(?:1_s1|2)_block/.test(a.id||"")) return "";
  const text = a.sourceSummary?.trim() || "";
  return internal.test(text) ? "" : text;
}

export function sourceDetails(a: Pick<Assessment,"sourceCitation"|"scopeNote">) {
  const citation = a.sourceCitation?.trim();
  return [
    citation,
    a.scopeNote?.trim(),
    citation && a.scopeNote ? "Eigenständige Übungsfragen. Die Schwierigkeit ist geschätzt." : ""
  ].filter((item): item is string => !!item);
}

export function printableExplanation(q: AssessmentQuestion) {
  const detail=q.structuredExplanation;
  return [q.explanation?.trim() || detail?.correctReasoning, detail?.reviewNote,
    detail?.sourceNote, ...(detail?.references || []).map(r=>r.title+" · "+r.url)]
    .filter(Boolean).join("\n");
}
