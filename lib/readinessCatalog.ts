import { ALTFRAGEN_ACCESS_CHANGED_EVENT } from "./altfragenAccess";
import { isStale, loadAssessmentSummaries, loadEkpSelfTestSummary, StudyLoadError } from "./assessmentClient";
import { completeQuestionIndex, normalizeLoadedAssessmentSummaries } from "./assessmentSummary";
import { currentPlan, PLAN_CHANGED_EVENT } from "./plusClient";
import { AUTH_SESSION_CHANGED_EVENT, ensureSession, getStoredSession } from "./supabaseClient";
import { mc2Catalog } from "./semesterFour";
import { isYearOneCatalog, mc1Catalog } from "./mc1Altfragen";
import { blockMatchesExam, catalogMatchesExam, examPool, type AltfragenExamId } from "./altfragenCatalog";
import { ekpCatalog, isEkpPractice } from "./ekpAltfragen";
import { examTerms, type ExamTerm } from "./examSemester";
import { practiceBlock, practiceScope } from "./practicePool";
import { isAltfragenValue, isThreeDContent, practiceCatalogId } from "./studyProgram";
import type { Assessment, AssessmentSummary } from "./types";

export type ExamScope = { term: ExamTerm; exam: AltfragenExamId };
export type Supplement = { access: boolean; extra: AssessmentSummary[] };

export function examFamily(term: ExamTerm) {
  return term.year === "year1"
    ? "year1"
    : term.year === "year4"
      ? "ekp"
      : term.year === "year2"
        ? term.semester === "fs" ? "mc2" : "mc1"
        : undefined;
}

type Family = NonNullable<ReturnType<typeof examFamily>>;
const inflight = new Map<string, Promise<Supplement>>();
const listeners = new Set<() => void>();
let generation = 0;
export const accessGeneration = () => generation;
export function subscribeToAccess(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function invalidate() {
  generation++;
  inflight.clear();
  for (const listener of listeners) listener();
}
if (typeof window !== "undefined") {
  for (const event of [AUTH_SESSION_CHANGED_EVENT, ALTFRAGEN_ACCESS_CHANGED_EVENT, PLAN_CHANGED_EVENT])
    window.addEventListener(event, invalidate);
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === "atlas-supabase-session-v1" || event.key.includes("altfragen-password"))
      invalidate();
  });
}

// The server verifies the account and grant in the same request as the index.
// Share only concurrent reads. Never persist protected IDs or a grant.
export async function readinessSupplement(family: Family | undefined): Promise<Supplement> {
  const plan = currentPlan();
  if (!family || plan.mode === "free" || (plan.mode === "plus" && !plan.approved))
    return { access: false, extra: [] };
  if (plan.mode === "loading" || plan.mode === "error") throw new Error("Zugang nicht bestätigt");
  const session = await ensureSession();
  if (!session || session.access_token !== getStoredSession()?.access_token)
    throw new StudyLoadError(401, "Bitte erneut anmelden.");
  const revision = generation;
  const key = JSON.stringify([session.user.id, session.access_token, family, revision]);
  const started = inflight.get(key);
  if (started) return started;
  const task = readFamily(family, session.access_token)
    .then((result) => {
      const current = getStoredSession();
      if (
        generation !== revision ||
        current?.user.id !== session.user.id ||
        current.access_token !== session.access_token
      )
        throw new Error("Zugang geändert");
      return result;
    })
    .finally(() => {
      if (inflight.get(key) === task) inflight.delete(key);
    });
  inflight.set(key, task);
  return task;
}

async function readFamily(family: Family, token: string): Promise<Supplement> {
  const response = await fetch("/api/altfragen/kataloge?family=" + family + "&view=readiness", {
    cache: "no-store",
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new StudyLoadError(response.status, "Altfragen nicht verfügbar.");
  const payload = await response.json();
  if (!Array.isArray(payload?.assessments)) throw new Error("Katalog fehlt");
  if (payload.access === false && !payload.assessments.length) return { access: false, extra: [] };
  if (payload.access !== true && payload.access !== undefined) throw new Error("Unklare Freigabe");
  const rows = normalizeLoadedAssessmentSummaries(payload.assessments);
  const seen = new Set<string>();
  const extra = rows.map(({ assessment: a }) => {
    if (
      !completeQuestionIndex(a) ||
      seen.has(a.id) ||
      !isAltfragenValue(a.block) ||
      !(family === "mc1"
        ? mc1Catalog(a.id)
        : family === "mc2" ? mc2Catalog(a.id)
        : family === "year1"
          ? isYearOneCatalog(a.id)
          : ekpCatalog(a.id)?.tag === "Altfrage")
    )
      throw new Error("Unvollständige Altfragen");
    seen.add(a.id);
    return a;
  });
  if (rows.length !== payload.assessments.length) throw new Error("Unvollständige Ausgabe");
  return { access: true, extra };
}

export function readinessCatalogs(base: AssessmentSummary[], supplement: Supplement | null) {
  const unique = new Map<string, AssessmentSummary>();
  for (const row of [...base, ...(supplement?.extra || [])]) {
    if (row.active !== false && !isThreeDContent(row) && (supplement?.access || !isAltfragenValue(row.block))) {
      unique.set(row.id, row);
    }
  }
  return [...unique.values()];
}

// The round decides the exam, even when the profile currently selects another semester.
export function roundExam(item: Assessment): ExamScope | null {
  const pool = practiceScope(item.id) || examPool(item.id);
  const source = item.id.startsWith("atlas_day_") ? item.questions[0]?.sourceAssessmentId || "" : item.id;
  const ekp = isEkpPractice(source) || ekpCatalog(source);
  const block = practiceBlock(item);
  for (const term of examTerms)
    for (const exam of term.exams) {
      if (
        pool
          ? pool.year === term.year && pool.exam === exam
          : ekp
            ? exam === "EKP"
            : isAltfragenValue(item.block)
              ? catalogMatchesExam(item, term.year, exam)
              : block && blockMatchesExam(block, term.year, exam)
      )
        return { term, exam };
    }
  return null;
}

// Only load the relevant exam family. The same list and timestamp are used
// on both sides of a submission, even if cloud sync completes during review.
export async function roundCatalogs({ term }: ExamScope) {
  const semester = practiceCatalogId(term.semester, term.year);
  const [base, supplement, self] = await Promise.all([
    loadAssessmentSummaries(semester),
    readinessSupplement(examFamily(term)),
    term.year === "year4" ? loadEkpSelfTestSummary() : null,
  ]);
  if (isStale(base)) throw new Error("Katalog nicht aktuell");
  const catalogs = readinessCatalogs(
    base.flatMap((row) => (row.assessment ? [row.assessment] : [])),
    supplement,
  );
  if (self) catalogs.push(self);
  return catalogs;
}
