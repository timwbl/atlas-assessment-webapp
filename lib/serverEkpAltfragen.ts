import "server-only";
import { getStore } from "@netlify/blobs";
import { validateAssessment } from "./assessmentValidator";
import { EKP_CATALOG, EKP_CATALOGS, ekpCatalog } from "./ekpAltfragen";
import type { Assessment } from "./types";

function store() {
  return getStore({ name: "atlas-altfragen", consistency: "strong", region: "eu-central-1" });
}

export function validateEkpCatalog(raw: unknown): Assessment {
  if (!raw || typeof raw !== "object" || !("id" in raw) || typeof raw.id !== "string"
    || !("active" in raw) || typeof raw.active !== "boolean") {
    throw new Error("Erwartet wird der EKP-Katalog mit einem ausdrücklichen Freigabestatus.");
  }
  const spec = ekpCatalog(raw.id);
  if (!spec) throw new Error("Unbekannter EKP-Katalog.");
  const result = validateAssessment({
    ...raw,
    title: spec.title,
    block: EKP_CATALOG.block,
    lectureCode: EKP_CATALOG.title
  });
  if (!result.ok) throw new Error(result.errors.slice(0, 8).join(" "));

  const assessment = result.value;
  const seen = new Set<string>();
  for (const question of assessment.questions) {
    if (!question.tags.includes(spec.tag) || EKP_CATALOGS.some((other) =>
      other.id !== spec.id && question.tags.includes(other.tag))) {
      throw new Error(`Falscher EKP-Fragentyp bei ${question.id}. Erwartet wird ${spec.tag}.`);
    }
    if (seen.has(question.id)) throw new Error(`Doppelte Frage ${question.id}.`);
    seen.add(question.id);
    const solution = question.structuredExplanation;
    if (assessment.active && (!solution?.correctReasoning || !solution.references?.length
      || question.options.some((option) => (question.type === "KPRIM" || !option.correct)
        && !solution.wrongAnswerExplanations[option.id]))) {
      throw new Error(`Bei ${question.id} fehlen Begründungen oder Fachquellen.`);
    }
    const optionIds = new Set(question.options.map(({ id }) => id));
    if (question.blockId || question.options.length < 2 || optionIds.size !== question.options.length) {
      throw new Error(`Unvollständige Frage oder Blockzuordnung bei ${question.id}.`);
    }
    if (assessment.active && question.reviewStatus !== "reviewed" && question.reviewStatus !== "verified") {
      throw new Error(`Vor der Freigabe muss ${question.id} redaktionell geprüft sein.`);
    }
  }
  return assessment;
}

export async function loadEkpAssessment(id: string, includeDraft = false): Promise<Assessment | null> {
  if (!ekpCatalog(id)) return null;
  const data = await store().get(id, { type: "json" });
  if (data === null) return null;
  const assessment = validateEkpCatalog(data);
  if (assessment.id !== id) throw new Error("Falscher EKP-Speicherschlüssel.");
  return assessment.active || includeDraft ? assessment : null;
}

export async function saveEkpAssessment(assessment: Assessment): Promise<boolean> {
  const storage = store();
  const current = await storage.getWithMetadata(assessment.id, { type: "json" });
  if (current && JSON.stringify(current.data) === JSON.stringify(assessment)) return true;
  if (current && !current.etag) return false;
  if (current) {
    const previous = validateEkpCatalog(current.data);
    const ids = new Set(assessment.questions.map(({ id }) => id));
    // A stale partial export must not silently discard already published questions.
    if (previous.active && previous.questions.some(({ id }) => !ids.has(id))) return false;
  }
  const condition = current?.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
  const result = await storage.setJSON(assessment.id, assessment, condition);
  return result.modified;
}
