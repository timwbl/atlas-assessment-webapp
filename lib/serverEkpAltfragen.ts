import "server-only";
import {serve,fixture,store as privateStore} from "./editorial/storage";
import { getStore } from "@netlify/blobs";
import { validateAssessment } from "./assessmentValidator";
import { EKP_CATALOG, EKP_CATALOGS, EKP_SELF_TEST_ID, ekpCatalog, isEkpSelfTest } from "./ekpAltfragen";
import type { Assessment } from "./types";

function store() {
  return getStore({
    name: "atlas-altfragen",
    consistency: "strong",
    region: "eu-central-1",
    async fetch(input, init) {
      // A cloned Next.js response can stall when the SDK awaits body.cancel()
      // on a missing key. Drain the small control responses independently.
      const response = await fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (response.status === 304) return response;
      if (response.body && (response.status !== 200 || init?.method?.toUpperCase() === "PUT")) {
        const body = await response.arrayBuffer();
        return new Response(body, { status: response.status, headers: response.headers });
      }
      return response;
    }
  });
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

// A warm function only needs a conditional read. Revalidate on every request
// so a changed, unpublished or deleted catalogue is never served from memory.
let publishedSelfTest: { etag: string; assessment: Assessment } | undefined;

async function readSelfTest() {
  const previous = publishedSelfTest;
  const blob = await store().getWithMetadata(EKP_SELF_TEST_ID, { type: "text", etag: previous?.etag });
  if (!blob) {
    publishedSelfTest = undefined;
    return null;
  }
  // With type "text", null data unambiguously means 304, even for JSON null.
  if (blob.data === null && previous) return previous.assessment;
  const assessment = validateEkpCatalog(JSON.parse(blob.data));
  if (!isEkpSelfTest(assessment.id)) throw new Error("Falscher EKP-Speicherschlüssel.");
  assessment.block = EKP_CATALOG.title;
  publishedSelfTest = assessment.active && blob.etag ? { etag: blob.etag, assessment } : undefined;
  return assessment;
}

async function readCatalog(id: string) {
  if(fixture())return await privateStore().get(id,{type:"json"}) as Assessment|null;
  if (isEkpSelfTest(id)) return readSelfTest();
  const data = await store().get(id, { type: "json" });
  if (data === null) return null;
  const assessment = validateEkpCatalog(data);
  if (assessment.id !== id) throw new Error("Falscher EKP-Speicherschlüssel.");
  return assessment;
}

export async function loadEkpAssessment(id: string, includeDraft = false,raw=false, strict=false): Promise<Assessment | null> {
  if (!ekpCatalog(id)) return null;
  // One unavailable EKP catalogue must not take the other exams offline.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const assessment = await Promise.race([
      readCatalog(id),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("EKP read timeout")), 6000);
      })
    ]);
    if(!assessment)return null;
    const current=raw?assessment:(await serve([assessment]))[0];
    return current&&(current.active||includeDraft)?current:null;
  } catch (cause) {
    if (strict) throw cause;
    console.warn("EKP catalogue unavailable", id);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function saveEkpAssessment(assessment: Assessment,initialOnly=false): Promise<boolean> {
  const storage = store();
  // Create atomically without reading an absent blob. On a conflict, only
  // replace a complete catalogue if its version is still the one we read.
  const created = await storage.setJSON(assessment.id, assessment, { onlyIfNew: true });
  if (created.modified) return true;
  if(initialOnly)return false;
  const current = await storage.getWithMetadata(assessment.id, { type: "json" });
  if (!current?.etag || !current.data) return false;
  if (JSON.stringify(current.data) === JSON.stringify(assessment)) return true;
  const previous = validateEkpCatalog(current.data);
  const ids = new Set(assessment.questions.map(({ id }) => id));
  if (previous.active && previous.questions.some(({ id }) => !ids.has(id))) return false;
  const result = await storage.setJSON(assessment.id, assessment, { onlyIfMatch: current.etag });
  return result.modified;
}
