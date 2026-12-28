"use client";

import { psychologyUser, psychologyId } from "./studyArea";
import { isStudyMenu, toStudyMenu, type StudyMenu } from "./studyMenu";
import { sameContent, versionHeaders } from "./roundContent";
import { isYearOneCatalog } from "./mc1Altfragen";
import { defaultStudySettings, matchesStudyProfile, retiredSimulationExam, settingsForSemester, studyProfileForLegacyId } from "./studyProgram";
import type {
  Assessment,
  ActiveQuizSession,
  AssessmentSummary,
  LoadedAssessment,
  LoadedAssessmentSummary
} from "./types";
import { validateAssessment } from "./assessmentValidator";
import { completeQuestionIndex, normalizeLoadedAssessmentSummaries } from "./assessmentSummary";
import type { CatalogFamily } from "./managedAltfragen";
import { isProtectedAltfragenCatalog } from "./altfragenCatalog";
import { EKP_SELF_TEST_ID, isEkpSelfTest, isEkpPractice } from "./ekpAltfragen";
import { isAltfragenBlock } from "./altfragenBlock";
import { currentPlan, initialStudyRequest, PLAN_CHANGED_EVENT } from "./plusClient";
import { AUTH_SESSION_CHANGED_EVENT, ensureSession, getStoredSession, type CloudSession } from "./supabaseClient";
import {
  readCachedMenu, writeCachedMenu,
  readCachedAssessment,
  readCachedAssessments,
  readCachedAssessmentSummaries,
  writeCachedAssessment,
  writeCachedAssessments,
  writeCachedAssessmentSummaries
} from "./assessmentCache";

let fullListRequest: Promise<LoadedAssessment[]> | null = null;
let warmSummaries: LoadedAssessmentSummary[] = [];
let summariesUntil = 0;
const stale = new WeakSet<object>();
export function isStale(item: object) { return stale.has(item); }

export class StudyLoadError extends Error {
  constructor(public readonly status:number, message:string) { super(message); }
}

function mayCache(a:Assessment | AssessmentSummary | StudyMenu) {
  return a.block !== "Psychologie" && !psychologyId(a.id) && !isProtectedAltfragenCatalog(a.id) && !isAltfragenBlock(a.block) &&
    !a.id.startsWith("atlas_day_") && !a.id.startsWith("altfragen_") && a.active !== false;
}
const studyContext = () => {
  const session=getStoredSession();
  const plan=currentPlan();
  return JSON.stringify([session?.user.id, session?.access_token, plan.mode, plan.mode==="plus" && plan.approved]);
};
let handoff: { assessment:Assessment; context:string; until:number } | undefined;
const protectedRequests=new Map<string,Promise<LoadedAssessmentSummary[]>>();
const summaryRequests = new Map<string, Promise<LoadedAssessmentSummary[]>>();
const termLists = new Map<string, {until: number; rows: LoadedAssessmentSummary[]}>();
type Transition<T> = {key:string; result:Promise<T>; until:number};
let catalogTransition: Transition<LoadedAssessmentSummary[]> | undefined;
let menuTransition: Transition<StudyMenu | null> | undefined;
let studyTransition: Transition<Assessment | null> | undefined;
const assessmentRequests = new Map<string, Promise<Assessment | null>>();

export type ActiveAssessmentLoadResult = {
  assessments: Assessment[];
  skipped: Array<{ file: string; errors: string[] }>;
};

export async function loadAssessments(): Promise<LoadedAssessment[]> {
  if (psychologyUser(getStoredSession()?.user)) return [];
  const mode=currentPlan().mode;
  if (mode==="free") return [];
  if (mode==="plus") return requestAssessmentList();
  fullListRequest ||= requestAssessmentList().finally(()=>{fullListRequest=null;});
  return fullListRequest;
}

async function medicineHeaders():Promise<Record<string,string>> {
  const session = await ensureSession();
  return session ? { Authorization: "Bearer " + session.access_token } : {};
}

async function requestAssessmentList(): Promise<LoadedAssessment[]> {
  try {
    const response = await fetch("/api/assessments/full", {
      cache: "no-store",
      headers: {
        Accept: "application/json", ...await medicineHeaders()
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
    if (!assessments.some(row=>row.assessment?.contentVersion))
      void writeCachedAssessments(assessments.filter(row=>row.assessment && mayCache(row.assessment)));
    return assessments;
  } catch (error) {
    if (currentPlan().mode==="plus" || currentPlan().mode==="free") throw error;
    const cached = normalizeLoadedAssessments(await readCachedAssessments()).filter(row=>row.assessment && mayCache(row.assessment));
    if (cached.some((item) => item.assessment)) return cached;

    const recovered = (await recoverAssessmentListFromDetails()).filter(row=>row.assessment && mayCache(row.assessment));
    if (recovered.some((item) => item.assessment)) {
      void writeCachedAssessments(recovered);
      return recovered;
    }

    throw error;
  }
}

// Only public catalogue metadata may be reused across screens. The caller
// can paint the local copy while a single fresh request runs in parallel.
let localSummaries: Promise<LoadedAssessmentSummary[]> | null = null;
function scopedRows(rows: LoadedAssessmentSummary[], semester: string) {
  if (!semester) return rows;
  if (semester === "EKP") return rows.filter(({assessment}) => isEkpPractice(assessment?.id));
  const term = studyProfileForLegacyId(semester);
  if (!term) return [];
  const settings = settingsForSemester(defaultStudySettings(), term.semester, term.studyYear);
  return rows.filter(({assessment}) => assessment && matchesStudyProfile(assessment, settings));
}

export function previewAssessmentSummaries(semester = "") {
  if (psychologyUser(getStoredSession()?.user)) return Promise.resolve([]);
  if (semester) return Promise.resolve(termLists.get(semester)?.rows ?? []);
  if (warmSummaries.length) return Promise.resolve(warmSummaries);
  localSummaries ||= readCachedAssessmentSummaries().then(normalizeLoadedAssessmentSummaries)
    .then(rows => rows.filter(row=>!row.assessment || mayCache(row.assessment))).catch(() => []);
  return localSummaries;
}

export async function loadAssessmentSummaries(semester = ""): Promise<LoadedAssessmentSummary[]> {
  if (psychologyUser(getStoredSession()?.user)) return [];
  if (catalogTransition?.key === studyContext()+":"+semester && catalogTransition.until > Date.now()) {
    const next = catalogTransition;
    catalogTransition = undefined;
    return next.result;
  }
  if (semester && semester !== "EKP" && !studyProfileForLegacyId(semester)) throw new Error("Ungültiges Fachsemester.");
  const list = termLists.get(semester);
  if (list && list.until > Date.now()) return list.rows;
  if (!semester && summariesUntil > Date.now()) return warmSummaries;
  const started = summaryRequests.get(semester);
  if (started) return started;
  const result = requestAssessmentSummaries(semester).finally(()=>summaryRequests.delete(semester));
  summaryRequests.set(semester, result);
  return result;
}

// Reuse a direct-entry request exactly once, only on the original account,
// route and semester. All validation and cache policy stay on the normal path.
function takeCurrentTerm(semester: string) {
  if (typeof window === "undefined") return;
  const host = window as Window & {
    __atlasTermStart?: {path: string; owner: string; semester: string; request: Promise<Response | null>};
  };
  const start = host.__atlasTermStart;
  if (!start) return;
  delete host.__atlasTermStart;
  if (start.path === window.location.pathname && start.owner === getStoredSession()?.user.id &&
      start.semester === semester) return start.request;
}

async function requestAssessmentSummaries(semester = ""): Promise<LoadedAssessmentSummary[]> {
  const url = "/api/assessments/summaries" + (semester ? "?semester=" + encodeURIComponent(semester) : "");
  try {
    const response = await (takeCurrentTerm(semester) ?? fetch(url, {headers:await medicineHeaders(), signal:AbortSignal.timeout(20_000)}));
    if (!response?.ok) {
      if (response && response.status < 500) throw new StudyLoadError(response.status,"Katalog nicht verfügbar.");
      throw new Error("Assessment-Katalog konnte nicht geladen werden.");
    }
    const payload = await response.json() as { assessments?: unknown };
    if (!Array.isArray(payload.assessments)) throw new Error("Assessment-Katalog ist unvollständig.");
    const rows = normalizeLoadedAssessmentSummaries(payload.assessments).filter(row=>!row.assessment || mayCache(row.assessment));
    if (rows.some(row => !completeQuestionIndex(row.assessment)) ||
        new Set(rows.map(row => row.assessment?.id)).size !== rows.length) {
      throw new Error("Die Übersicht der Übungen ist unvollständig.");
    }
    const assessments = scopedRows(rows, semester);
    if (response.headers?.get("X-Atlas-Cache")==="offline") {
      stale.add(assessments);
    } else if (response.headers?.get("cache-control")?.includes("no-store") || assessments.some(row=>row.assessment?.contentVersion)) {
      warmSummaries = [];
      localSummaries = Promise.resolve([]);
      summariesUntil = 0;
      termLists.clear();
    } else if (semester) {
      // Never replace the complete offline library with a single semester.
      void writeCachedAssessmentSummaries(assessments, semester);
      termLists.set(semester, {rows: assessments, until: Date.now()+60_000});
    } else {
      warmSummaries = assessments;
      localSummaries = Promise.resolve(assessments);
      summariesUntil = Date.now()+60_000;
      void writeCachedAssessmentSummaries(assessments);
    }
    return assessments;
  } catch (error) {
    if (error instanceof StudyLoadError) throw error;
    const disk = semester && !termLists.has(semester)
      ? normalizeLoadedAssessmentSummaries(await readCachedAssessmentSummaries(semester).catch(()=>[]))
        .filter(row=>row.assessment && !row.assessment.contentVersion && mayCache(row.assessment)) : [];
    const cached = termLists.get(semester)?.rows ?? scopedRows(disk.length ? disk : await previewAssessmentSummaries(), semester);
    if (cached.some((item) => item.assessment)) {
      stale.add(cached);
      return cached;
    }
    throw error;
  }
}

// Next calls onNavigate only for an actual same-tab navigation. Start data and
// route together, then pass this request once to that screen. No hover work.
export function beginCatalogNavigation(semester: string) {
  if (semester !== "EKP" && !studyProfileForLegacyId(semester)) return;
  const key = studyContext()+":"+semester;
  const result = loadAssessmentSummaries(semester);
  const entry = catalogTransition = {key, result, until:Date.now()+4000};
  void result.catch(()=>{ if (catalogTransition===entry) catalogTransition=undefined; });
  setTimeout(()=>{ if (catalogTransition===entry) catalogTransition=undefined; },4000);
}

// A public lecture menu needs counts and identities, never stems, answers or
// solutions. Access-controlled catalogues retain their dedicated server paths.
export async function loadStudyMenu(id: string): Promise<StudyMenu | Assessment | null> {
  if (psychologyUser(getStoredSession()?.user) || psychologyId(id)) return null;
  if (!id.startsWith("assessment_") || isProtectedAltfragenCatalog(id) ||
      !["off","included"].includes(currentPlan().mode)) return loadStudyAssessment(id);
  if (menuTransition?.key === studyContext()+":"+id && menuTransition.until > Date.now()) {
    const next = menuTransition;
    menuTransition = undefined;
    return next.result;
  }
  return requestStudyMenu(id);
}

async function fetchLecture(url: string) {
  const early = currentPlan().mode === "off" ? await initialStudyRequest(url, getStoredSession()) : null;
  return early ?? fetch(url, {headers:await medicineHeaders(), cache:"no-store",signal:AbortSignal.timeout(20_000)});
}

async function requestStudyMenu(id: string): Promise<StudyMenu | null> {
  try {
    const response = await fetchLecture("/api/assessments/"+encodeURIComponent(id)+"?view=menu");
    if (response.status===404 || response.status===410) return null;
    if (!response.ok) throw new StudyLoadError(response.status,"Übung nicht verfügbar.");
    const payload = await response.json() as {menu?:unknown;assessment?:unknown};
    let menu = payload.menu;
    if (!menu && isRecord(payload.assessment)) {
      // A previous server can still reply in the original format during rollout.
      const a = payload.assessment;
      if (a.id===id && Array.isArray(a.questions) && !a.questions.length) throw new StudyLoadError(422,"Keine Fragen.");
      const result = validateAssessment(a);
      if (result.ok && result.value.id===id) menu = toStudyMenu(result.value);
    }
    if (!isStudyMenu(menu, id)) throw new StudyLoadError(409,"Übungsdaten unvollständig.");
    if (menu.active === false) return null;
    if (!menu.contentVersion && mayCache(menu) && !response.headers.get("cache-control")?.includes("no-store"))
      void writeCachedMenu(menu);
    return menu;
  } catch (error) {
    if ((error instanceof StudyLoadError && error.status < 500) || !["off","included"].includes(currentPlan().mode)) throw error;
    const saved = await readCachedMenu(id);
    if (!isStudyMenu(saved,id) || saved.contentVersion || !mayCache(saved)) throw error;
    stale.add(saved);
    return saved;
  }
}

export function beginStudyNavigation(id: string, menu: boolean) {
  if (!id.startsWith("assessment_") || isProtectedAltfragenCatalog(id) || currentPlan().mode !== "off") return;
  const key = studyContext()+":"+id;
  if (menu) {
    if (menuTransition?.key===key && menuTransition.until > Date.now()) return;
    const result = requestStudyMenu(id);
    const entry = menuTransition = {key, result, until:Date.now()+4000};
    void result.catch(()=>{ if (menuTransition===entry) menuTransition=undefined; });
    setTimeout(()=>{ if (menuTransition===entry) menuTransition=undefined; },4000);
    return;
  }
  const result = loadStudyAssessment(id);
  const entry = studyTransition = {key, result, until:Date.now()+4000};
  void result.catch(()=>{ if (studyTransition===entry) studyTransition=undefined; });
  setTimeout(()=>{ if (studyTransition===entry) studyTransition=undefined; },4000);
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
  if (psychologyUser(getStoredSession()?.user) || psychologyId(id)) return null;
  if (currentPlan().mode==="free") return null;
  if (isProtectedAltfragenCatalog(id) || currentPlan().mode==="plus") return requestProtectedAssessment(id);
  const key = studyContext()+":"+id;
  const existing = assessmentRequests.get(key);
  if (existing) return existing;

  const request = requestAssessmentById(id);
  assessmentRequests.set(key, request);
  try {
    return await request;
  } finally {
    assessmentRequests.delete(key);
  }
}

export type RoundSource = {id: string; questionIds: string[]};

export async function loadRoundSources(id: string, signal: AbortSignal): Promise<RoundSource[]> {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte erneut anmelden.");
  const response = await fetch(`/api/assessments/${encodeURIComponent(id)}?view=round`, {
    signal:AbortSignal.any([signal, AbortSignal.timeout(20_000)]), cache: "no-store", headers: { Authorization: `Bearer ${session.access_token}` }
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
    cache:"no-store", signal: AbortSignal.timeout(20_000), headers:{Authorization:"Bearer " + session.access_token}
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Selbsttestfragen konnten nicht geladen werden.");
  const [row] = normalizeLoadedAssessmentSummaries([await response.json()]);
  const item = row?.assessment;
  if (!completeQuestionIndex(item) || !isEkpSelfTest(item.id) || item.block !== "EKP")
    throw new Error("Die Übersicht der Selbsttestfragen ist unvollständig.");
  return item;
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
    if (handoff?.context!==studyContext()) handoff=undefined;
    const prefix = studyContext()+":";
    if (!menuTransition?.key.startsWith(prefix)) menuTransition=undefined;
    if (!studyTransition?.key.startsWith(prefix)) studyTransition=undefined;
    if (!catalogTransition?.key.startsWith(prefix)) catalogTransition=undefined;
    selfTestSummary.onSessionChange();
    selfTestQuestions.onSessionChange();
  };
  window.addEventListener(AUTH_SESSION_CHANGED_EVENT, sync);
  window.addEventListener("storage", sync);
  window.addEventListener(PLAN_CHANGED_EVENT, sync);
  window.addEventListener("atlas-altfragen-access-changed", () => {
    handoff=undefined;
    protectedRequests.clear();
  });
}

// The editor continues to use loadAssessmentById for a fresh read including drafts.
export async function loadStudyAssessment(id: string) {
  if (psychologyUser(getStoredSession()?.user) || psychologyId(id)) return null;
  if (!isEkpSelfTest(id)) {
    const context=studyContext();
    if (studyTransition?.key===context+":"+id && studyTransition.until>Date.now()) {
      const next = studyTransition;
      studyTransition = undefined;
      return next.result;
    }
    if (handoff && handoff.context===context && handoff.assessment.id===id && handoff.until>Date.now())
      return handoff.assessment;
    const item=await loadAssessmentById(id);
    if (!item || item.active===false) return null;
    if (item.id!==id) throw new StudyLoadError(409,"Die geladene Übung stimmt nicht mit der Auswahl überein.");
    if (!item.contentVersion && currentPlan().mode!=="plus" && !isStale(item) && mayCache(item) && context===studyContext())
      handoff={context,assessment:item,until:Date.now()+30_000};
    return item;
  }
  if (["free", "loading", "error"].includes(currentPlan().mode)) return null;
  const item = await selfTestQuestions.load();
  if (!item) throw new StudyLoadError(404,"Die Selbsttestfragen sind gerade nicht verfügbar.");
  return item;
}

export function prepareEkpSelfTest() {
  void loadStudyAssessment(EKP_SELF_TEST_ID).catch(() => {
    // An explicit open can retry after a speculative request failed.
  });
}

export async function loadProtectedAltfragenSummaries(family?: CatalogFamily, strict=false): Promise<LoadedAssessmentSummary[]> {
  if (psychologyUser(getStoredSession()?.user)) return [];
  const session = await ensureSession();
  if (!session) {
    if (strict) throw new StudyLoadError(401,"Melde dich erneut an, um die Altfragen zu öffnen.");
    return [];
  }
  const key=studyContext()+":"+(family || "all")+":"+strict;
  const prior=protectedRequests.get(key);
  if (prior) return prior;
  const request=requestPrivateSummaries(session,strict,family).finally(()=>{
    if (protectedRequests.get(key)===request) protectedRequests.delete(key);
  });
  protectedRequests.set(key,request);
  return request;
}

async function requestPrivateSummaries(session:CloudSession,strict:boolean,family?:string) {
  const context=studyContext();
  const response = await fetch("/api/altfragen/kataloge" + (family ? "?family=" + family : ""), {
    cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (response.status === 401 || response.status === 403) {
    if (strict) throw new StudyLoadError(response.status,response.status===401?"Bitte melde dich erneut an.":"Die Freigabe für diese Altfragen fehlt.");
    return [];
  }
  if (!response.ok) throw new Error("Die geschützten Altfragen konnten nicht geladen werden.");
  const payload = await response.json() as { assessments?: unknown };
  if (strict && !Array.isArray(payload.assessments)) throw new StudyLoadError(409,"Der Katalog hat sich geändert. Lade ihn erneut.");
  return context===studyContext() ? normalizeLoadedAssessmentSummaries(payload.assessments) : [];
}

// Only called after the active catalogue and current access were checked.
// A previously saved edition is never handed off to a new round or stored
// in the public offline cache. Older servers may ignore edition headers.
export async function loadSavedEdition(current:Assessment,saved:ActiveQuizSession):Promise<Assessment> {
  if (current.id!==saved.assessmentId) throw new StudyLoadError(409,"Falsche Runde.");
  if (sameContent(current,saved)) return current;
  const earlier=await requestProtectedAssessment(current.id,undefined,versionHeaders(saved));
  if (!earlier || earlier.active===false || !sameContent(earlier,saved))
    throw new StudyLoadError(409,"Die frühere Fassung ist nicht mehr verfügbar.");
  return earlier;
}

async function requestProtectedAssessment(id: string, verifiedSession?: CloudSession, edition:Record<string,string>={}): Promise<Assessment | null> {
  const session = verifiedSession ?? await ensureSession();
  if (!session) throw new StudyLoadError(401,"Melde dich mit deinem freigeschalteten ATLAS-Konto an.");
  const response = await fetch(`/api/assessments/${encodeURIComponent(id)}`, {
    cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { ...edition, Authorization: `Bearer ${session.access_token}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new StudyLoadError(response.status,payload?.error || "Der geschützte Katalog konnte nicht geladen werden.");
  }
  const payload = await response.json() as { assessment?: unknown };
  if (isRecord(payload.assessment)&&payload.assessment.id===id&&Array.isArray(payload.assessment.questions)&&!payload.assessment.questions.length)
    throw new StudyLoadError(422,"Noch keine Fragen verfügbar.");
  const result = validateAssessment(payload.assessment);
  if (!result.ok || result.value.id!==id) throw new StudyLoadError(409,"Der geschützte Katalog enthält ungültige Daten.");
  return result.value;
}

async function requestAssessmentById(id: string): Promise<Assessment | null> {
  const local = readCachedAssessment(id).catch(()=>null);
  try {
    const response = await fetchLecture("/api/assessments/"+encodeURIComponent(id));
    if (response.status===404 || response.status===410) return null;
    if (!response.ok) throw new StudyLoadError(response.status,"Übung nicht verfügbar.");
    const payload = await response.json() as {assessment?:unknown};
    if(isRecord(payload.assessment) && payload.assessment.id===id && Array.isArray(payload.assessment.questions) && payload.assessment.questions.length===0)
      throw new StudyLoadError(422,"Noch keine Fragen verfügbar.");
    const result=validateAssessment(payload.assessment);
    if (!result.ok || result.value.id!==id) throw new StudyLoadError(409,"Der Inhalt hat sich geändert.");
    if (result.value.active===false) return null;
    if (!result.value.contentVersion && mayCache(result.value)) void writeCachedAssessment(result.value);
    return result.value;
  } catch (error) {
    // Never substitute a stale public or personal copy for a server decision.
    if (error instanceof StudyLoadError && error.status<500) throw error;
    if (["loading","error","free","plus"].includes(currentPlan().mode)) throw error;
    const cached = await local;
    const parsed = cached && validateAssessment(cached);
    const item=parsed?.ok && parsed.value.id===id ? parsed.value :
      normalizeLoadedAssessments(await readCachedAssessments()).find(row=>row.assessment?.id===id)?.assessment;
    if (item && mayCache(item)) {
      stale.add(item);
      return item;
    }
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
              Accept: "application/json", ...await medicineHeaders()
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
