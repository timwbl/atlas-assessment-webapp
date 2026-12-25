"use client";

import { isYearOneCatalog } from "./mc1Altfragen";
import { retiredSimulationExam } from "./studyProgram";
import type {
  Assessment,
  AssessmentSummary,
  LoadedAssessment,
  LoadedAssessmentSummary
} from "./types";
import { validateAssessment } from "./assessmentValidator";
import { normalizeLoadedAssessmentSummaries } from "./assessmentSummary";
import { isProtectedAltfragenCatalog } from "./altfragenCatalog";
import { EKP_SELF_TEST_ID, isEkpSelfTest } from "./ekpAltfragen";
import { currentPlan } from "./plusClient";
import { AUTH_SESSION_CHANGED_EVENT, ensureSession, getStoredSession, type CloudSession } from "./supabaseClient";
import {
  readCachedAssessment,
  readCachedAssessments,
  readCachedAssessmentSummaries,
  writeCachedAssessment,
  writeCachedAssessments,
  writeCachedAssessmentSummaries
} from "./assessmentCache";

let fullListRequest: Promise<LoadedAssessment[]> | null = null;
let warmSummaries: LoadedAssessmentSummary[] = [];
let summaryListRequest: Promise<LoadedAssessmentSummary[]> | null = null;
const assessmentRequests = new Map<string, Promise<Assessment | null>>();

export type ActiveAssessmentLoadResult = {
  assessments: Assessment[];
  skipped: Array<{ file: string; errors: string[] }>;
};

export async function loadAssessments(): Promise<LoadedAssessment[]> {
  const mode=currentPlan().mode;
  if (mode==="free") return [];
  if (mode==="plus") return requestAssessmentList();
  fullListRequest ||= requestAssessmentList().finally(()=>{fullListRequest=null});
  return fullListRequest;
}

async function requestAssessmentList(): Promise<LoadedAssessment[]> {
  try {
    const response = await fetch("/api/assessments/full", {
      cache: "no-store",
      headers: {
        Accept: "application/json"
      }
    });
    if (!response.ok) throw new Error("Assessments konnten nicht geladen werden.");
    const payload = await response.json() as { assessments?: unknown };
    const assessments = normalizeLoadedAssessments(payload.assessments);
    if (
      Array.isArray(payload.assessments)
      && payload.assessments.length
      && !assessments.some((item) => item.assessment)
    ) {
      throw new Error("Der Assessment-Katalog enthielt keine vollständigen Fragedaten.");
    }
    void writeCachedAssessments(assessments);
    return assessments;
  } catch (error) {
    if (currentPlan().mode==="plus" || currentPlan().mode==="free") throw error;
    const cached = normalizeLoadedAssessments(await readCachedAssessments());
    if (cached.some((item) => item.assessment)) return cached;

    const recovered = await recoverAssessmentListFromDetails();
    if (recovered.some((item) => item.assessment)) {
      void writeCachedAssessments(recovered);
      return recovered;
    }

    fullListRequest = null;
    throw error;
  }
}

// Only public catalogue metadata may be reused across screens. The caller
// can paint the local copy while a single fresh request runs in parallel.
let localSummaries: Promise<LoadedAssessmentSummary[]> | null = null;
export function previewAssessmentSummaries() {
  if (warmSummaries.length) return Promise.resolve(warmSummaries);
  localSummaries ||= readCachedAssessmentSummaries().then(normalizeLoadedAssessmentSummaries).then(rows => rows.filter(row=>!isYearOneCatalog(row.assessment?.id || ""))).catch(() => []);
  return localSummaries;
}
export async function loadAssessmentSummaries(): Promise<LoadedAssessmentSummary[]> {
  summaryListRequest ||= requestAssessmentSummaries().finally(()=>{summaryListRequest=null});
  return summaryListRequest;
}

async function requestAssessmentSummaries(): Promise<LoadedAssessmentSummary[]> {
  const local = previewAssessmentSummaries();

  try {
    const response = await fetch("/api/assessments/summaries");
    if (!response.ok) throw new Error("Assessment-Katalog konnte nicht geladen werden.");
    const payload = await response.json() as { assessments?: unknown };
    if (!Array.isArray(payload.assessments)) {
      throw new Error("Assessment-Katalog ist unvollständig.");
    }
    const assessments = normalizeLoadedAssessmentSummaries(payload.assessments).filter(row=>!isYearOneCatalog(row.assessment?.id || ""));
    if (assessments.length && !assessments.some((item) => item.assessment)) {
      throw new Error("Der Assessment-Katalog enthielt keine gültigen Übersichten.");
    }
    warmSummaries = assessments;
    void writeCachedAssessmentSummaries(assessments);
    return assessments;
  } catch (error) {
    const cached = await local;
    if (cached.some((item) => item.assessment)) return cached;
    summaryListRequest = null;
    throw error;
  }
}

export async function loadActiveAssessments(): Promise<Assessment[]> {
  return (await loadActiveAssessmentsWithDiagnostics()).assessments;
}

export async function loadActiveAssessmentsWithDiagnostics(): Promise<ActiveAssessmentLoadResult> {
  const loaded = await loadAssessments();
  return {
    assessments: loaded
      .map((item) => item.assessment)
      .filter((assessment): assessment is Assessment => !!assessment),
    skipped: loaded
      .filter((item) => !item.assessment && item.errors.length > 0)
      .map((item) => ({ file: item.file, errors: item.errors }))
  };
}

export async function loadAssessmentById(id: string): Promise<Assessment | null> {
  if (currentPlan().mode==="free") return null;
  if (isProtectedAltfragenCatalog(id) || currentPlan().mode==="plus") return requestProtectedAssessment(id);
  const existing = assessmentRequests.get(id);
  if (existing) return existing;

  const request = requestAssessmentById(id);
  assessmentRequests.set(id, request);
  try {
    return await request;
  } finally {
    assessmentRequests.delete(id);
  }
}

export type RoundSource = {id: string; questionIds: string[]};

export async function loadRoundSources(id: string, signal: AbortSignal): Promise<RoundSource[]> {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte erneut anmelden.");
  const response = await fetch(`/api/assessments/${encodeURIComponent(id)}?view=round`, {
    signal, cache: "no-store", headers: { Authorization: `Bearer ${session.access_token}` }
  });
  if (!response.ok) throw new Error("Fragenzahl nicht verfügbar.");
  const { sources } = await response.json();
  if (!Array.isArray(sources)) throw new Error("Ungültige Fragenliste.");
  return sources;
}

// A short, tab-local handoff between library, details and quiz. Never put
// signed-in questions in the public IndexedDB cache or reuse another login.
function selfTestLoader<T extends Assessment | AssessmentSummary>(
  read: (session: CloudSession) => Promise<T | null>, lifetime: number
) {
  type Entry = {
    user: string; token: string; mode: string; expires: number;
    request: Promise<T | null>; value?: T;
  };
  let entry: Entry | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function clear() {
    clearTimeout(timer);
    entry = undefined;
  }
  function current() {
    if (!entry) return undefined;
    const session = getStoredSession();
    if (!session || entry.user !== session.user.id || entry.token !== session.access_token ||
        entry.mode !== currentPlan().mode || entry.expires <= Date.now() ||
        (session.expires_at && session.expires_at * 1000 <= Date.now())) return undefined;
    return entry;
  }
  async function load() {
    const session = await ensureSession();
    if (!session) { clear(); return null; }
    if (getStoredSession()?.access_token !== session.access_token) return null;
    const hit = current();
    if (hit) return hit.request;
    clear();
    const request = read(session).then(item => {
      if (current() !== next) return null;
      if (!item?.active || !isEkpSelfTest(item.id) || item.block !== "EKP") return null;
      next.value = item;
      return item;
    }).finally(() => {
      if (entry === next && !next.value) clear();
    });
    const next: Entry = {
      user: session.user.id, token: session.access_token, mode: currentPlan().mode,
      expires: Date.now() + lifetime, request
    };
    entry = next;
    timer = setTimeout(clear, lifetime);
    return request;
  }
  return { load, clear, preview: () => current()?.value, onSessionChange: () => { if (!current()) clear(); } };
}

const selfTestSummary = selfTestLoader<AssessmentSummary>(async session => {
  const response = await fetch("/api/assessments/ekp-summary", {
    cache:"no-store", headers:{Authorization:"Bearer " + session.access_token}
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Selbsttestfragen konnten nicht geladen werden.");
  const [row] = normalizeLoadedAssessmentSummaries([await response.json()]);
  const item = row?.assessment;
  return item ?? null;
}, 60_000);

const selfTestQuestions = selfTestLoader<Assessment>(
  session => requestProtectedAssessment(EKP_SELF_TEST_ID, session), 45_000
);

export const loadEkpSelfTestSummary = selfTestSummary.load;
export const previewEkpSelfTestSummary = selfTestSummary.preview;
export function clearEkpSelfTest() {
  selfTestSummary.clear();
  selfTestQuestions.clear();
}

if (typeof window !== "undefined") {
  const sync = () => {
    selfTestSummary.onSessionChange();
    selfTestQuestions.onSessionChange();
  };
  window.addEventListener(AUTH_SESSION_CHANGED_EVENT, sync);
  window.addEventListener("storage", sync);
}

// The editor continues to use loadAssessmentById for a fresh read including drafts.
export async function loadStudyAssessment(id: string) {
  if (!isEkpSelfTest(id)) return loadAssessmentById(id);
  if (["free", "loading", "error"].includes(currentPlan().mode)) return null;
  const item = await selfTestQuestions.load();
  if (!item) throw new Error("Die Selbsttestfragen sind gerade nicht verfügbar.");
  return item;
}

export function prepareEkpSelfTest() {
  void loadStudyAssessment(EKP_SELF_TEST_ID).catch(() => {
    // An explicit open can retry after a speculative request failed.
  });
}

export async function loadProtectedAltfragenSummaries(family?: "ekp" | "mc1" | "year1"): Promise<LoadedAssessmentSummary[]> {
  const session = await ensureSession();
  if (!session) return [];
  const response = await fetch("/api/altfragen/kataloge" + (family ? "?family=" + family : ""), {
    cache: "no-store",
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (response.status === 401 || response.status === 403) return [];
  if (!response.ok) throw new Error("Die geschützten Altfragen konnten nicht geladen werden.");
  const payload = await response.json() as { assessments?: unknown };
  return normalizeLoadedAssessmentSummaries(payload.assessments);
}

async function requestProtectedAssessment(id: string, verifiedSession?: CloudSession): Promise<Assessment | null> {
  const session = verifiedSession ?? await ensureSession();
  if (!session) throw new Error("Melde dich mit deinem freigeschalteten ATLAS-Konto an.");
  const response = await fetch(`/api/assessments/${encodeURIComponent(id)}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || "Der geschützte Katalog konnte nicht geladen werden.");
  }
  const payload = await response.json() as { assessment?: unknown };
  const result = validateAssessment(payload.assessment);
  if (!result.ok) throw new Error("Der geschützte Katalog enthält ungültige Daten.");
  return result.value;
}

async function requestAssessmentById(id: string): Promise<Assessment | null> {
  const cached = await readCachedAssessment(id);

  try {
    const response = await fetch(`/api/assessments/${encodeURIComponent(id)}`);
    if ([401,403,404].includes(response.status)) return null;
    if (!response.ok) throw new Error("Assessment konnte nicht geladen werden.");
    const payload = await response.json() as { assessment?: unknown };
    const result = validateAssessment(payload.assessment);
    const assessment = result.ok ? result.value : null;
    if (!assessment) {
      throw new Error("Assessment-Daten sind unvollständig oder beschädigt.");
    }
    if (assessment) void writeCachedAssessment(assessment);
    return assessment;
  } catch (error) {
    if (cached) {
      const cachedResult = validateAssessment(cached);
      if (cachedResult.ok) return cachedResult.value;
    }

    const legacyCache = normalizeLoadedAssessments(await readCachedAssessments());
    const legacyAssessment = legacyCache
      .map((item) => item.assessment)
      .find((assessment) => assessment?.id === id) || null;
    if (legacyAssessment) return legacyAssessment;
    throw error;
  }
}

function normalizeLoadedAssessments(value: unknown): LoadedAssessment[] {
  if (!Array.isArray(value)) return [];

  return value.map((item, index): LoadedAssessment => {
    const record = isRecord(item) ? item : {};
    const file = typeof record.file === "string" && record.file.trim()
      ? record.file
      : `assessment-${index + 1}.json`;
    const rawAssessment = "assessment" in record ? record.assessment : item;

    if (rawAssessment === null) {
      return {
        file,
        assessment: null,
        errors: stringList(record.errors),
        warnings: stringList(record.warnings)
      };
    }

    const result = validateAssessment(rawAssessment);
    if (!result.ok) {
      return {
        file,
        assessment: null,
        errors: result.errors.length
          ? result.errors
          : ["Assessment-Daten sind unvollständig."],
        warnings: []
      };
    }

    return {
      file,
      assessment: result.value.active === false ? null : result.value,
      errors: result.value.active === false ? ["Assessment ist deaktiviert."] : [],
      warnings: [
        ...stringList(record.warnings),
        ...result.warnings
      ]
    };
  }).filter(row => !retiredSimulationExam(row.assessment?.id) && !isYearOneCatalog(row.assessment?.id || ""));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

async function recoverAssessmentListFromDetails(): Promise<LoadedAssessment[]> {
  try {
    const summaries = await requestAssessmentSummaries();
    const active = summaries.filter((item) => item.assessment?.active !== false && item.assessment?.id);
    const recovered: LoadedAssessment[] = [];

    for (let index = 0; index < active.length; index += 8) {
      const batch = active.slice(index, index + 8);
      const results = await Promise.all(batch.map(async (item): Promise<LoadedAssessment> => {
        try {
          const id = item.assessment?.id || "";
          const response = await fetch(`/api/assessments/${encodeURIComponent(id)}`, {
            cache: "no-store",
            headers: {
              Accept: "application/json"
            }
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json() as { assessment?: unknown };
          const result = validateAssessment(payload.assessment);
          if (!result.ok) {
            return { file: item.file, assessment: null, errors: result.errors, warnings: [] };
          }
          return {
            file: item.file,
            assessment: result.value,
            errors: [],
            warnings: result.warnings
          };
        } catch (detailError) {
          return {
            file: item.file,
            assessment: null,
            errors: [
              detailError instanceof Error
                ? detailError.message
                : "Assessment konnte nicht einzeln wiederhergestellt werden."
            ],
            warnings: []
          };
        }
      }));
      recovered.push(...results);
    }

    return recovered;
  } catch {
    return [];
  }
}
