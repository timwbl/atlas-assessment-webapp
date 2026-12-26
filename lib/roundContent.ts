import type { Assessment, AssessmentQuestion, ContentVersions } from "./types";

// Editions are optional. The static catalogue and older sessions carry none.
// In a mixed round each question belongs to one source lecture.
export function roundVersions(assessment: Assessment, questions: AssessmentQuestion[]): ContentVersions {
  const versions = new Map<string, string>();
  for (const q of questions) {
    if (q.sourceAssessmentId && q.sourceVersion) versions.set(q.sourceAssessmentId, q.sourceVersion);
  }
  return {
    ...(assessment.contentVersion && { contentVersion: assessment.contentVersion }),
    ...(versions.size && { sourceVersions: Object.fromEntries(versions) }),
  };
}

export function sameContent(assessment: Assessment, saved: ContentVersions) {
  if (saved.contentVersion && assessment.contentVersion !== saved.contentVersion) return false;
  if (!saved.sourceVersions) return true;
  const sources = new Map<string, string>();
  for (const q of assessment.questions) {
    if (!q.sourceAssessmentId) continue;
    const expected = saved.sourceVersions[q.sourceAssessmentId];
    if (expected && q.sourceVersion !== expected) return false;
    if (q.sourceVersion) sources.set(q.sourceAssessmentId, q.sourceVersion);
  }
  return Object.entries(saved.sourceVersions).every(([id, key]) => sources.get(id) === key);
}

// The reporting UI can identify an option after shuffling, including when
// the current round was drawn from several published lectures.
export function reportTarget(assessment: Assessment, question: AssessmentQuestion, mixed: boolean) {
  return {
    assessmentId: mixed ? question.sourceAssessmentId! : assessment.id,
    questionId: mixed ? question.sourceQuestionId! : question.id,
    options: question.options,
    sourceVersion: question.sourceVersion || assessment.contentVersion,
  };
}

// Do not send arbitrary header values from browser storage. A malformed pin
// must fail closed, not silently download a newer answer key for this round.
export function versionHeaders(saved?: ContentVersions): Record<string, string> {
  const headers: Record<string, string> = {};
  const keyIsValid = (key: unknown) => typeof key === "string" && /^[a-f0-9]{32}$/.test(key);
  if (saved?.contentVersion) {
    if (!keyIsValid(saved.contentVersion)) throw new Error("Ungültige Katalogfassung.");
    headers["X-Atlas-Version"] = saved.contentVersion;
  }
  if (saved?.sourceVersions) {
    const sources = saved.sourceVersions;
    if (Array.isArray(sources) || typeof sources !== "object" || !Object.values(sources).every(keyIsValid)) {
      throw new Error("Ungültige Quellen der gespeicherten Runde.");
    }
    if (Object.keys(sources).length) headers["X-Atlas-Sources"] = encodeURIComponent(JSON.stringify(sources));
  }
  return headers;
}
