"use client";

import { psychologyId } from "./studyArea";
import { mc1Destination, isLegacyMc1Series } from "./mc1Altfragen";
import { clearReadiness } from "./readinessPreview";
import { isMixedRound } from "./practicePool";
import { answersIn, recentAnswers } from "./examInsights";
import { afterAnswer, needsReview } from "./training";
import { isAnswered, stableAnswer } from "./score";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "./supabaseClient";
import type {
  QuestionHistory,
  ActiveQuizSession,
  Assessment,
  AssessmentProgress,
  QuizAttempt,
  QuizResultRow,
  QuestionStat
} from "./types";

const STORAGE_KEY = "atlas-assessment-progress-v1";
export const PROGRESS_CONFIRMED_EVENT = "atlas-progress-confirmed";
export const LOCAL_PROGRESS_SAVED_EVENT = "atlas-local-progress-saved";
export const PROGRESS_CHANGED_EVENT = "atlas-progress-changed";
let memoryProgress: Record<string, AssessmentProgress> | null = null;
let historyKey = "";
function accountKey() {
  const id = getStoredSession()?.user.id;
  return id ? `${STORAGE_KEY}:ekp:${id}` : "";
}
let storageListenerReady = false;

// Retain the existing EKP key. Older unscoped Altfragen caches cannot be
// attributed to a particular account, so keep them intact until cloud sync.
let legacyAltfragen: Record<string, AssessmentProgress> = {};
function personal(id: string) {
  return id.startsWith("altfragen_");
}

function emptyProgress(assessmentId: string): AssessmentProgress {
  return {
    assessmentId,
    attempts: [],
    questionStats: {},
    bestScore: 0,
    lastScore: null,
    errorTags: {}
  };
}

// Carry over individual observations without turning an old cross-block round
// into three completed rounds. Keep original results untouched for past reviews.
export function includeMc1History(all:Record<string,AssessmentProgress>) {
  for (const [oldId,source] of Object.entries(all)) {
    if(!isLegacyMc1Series(oldId)) continue;
    const split = new Map<string,AssessmentProgress>();
    const history=mergeQuestionHistory(source.questionHistory,...source.attempts.map(historyFromAttempt));
    const responses=recentAnswers(source.recentResponses,answersIn(history));
    for(const id of new Set([...Object.keys(source.questionStats),...Object.keys(history),...responses.map(r=>r.questionId)])) {
      const target = mc1Destination(id);
      if(!target || !id.startsWith(oldId+"_")) continue;
      const slice=split.get(target) || emptyProgress(target);
      split.set(target,slice);
      if(source.questionStats[id]) slice.questionStats[id]=source.questionStats[id];
      if(history[id]) (slice.questionHistory ||= {})[id]=history[id];
      slice.recentResponses=responses.filter(r=>mc1Destination(r.questionId)===target);
    }
    for(const [id,slice] of split) {
      const current=all[id] || emptyProgress(id);
      const merged=mergeProgress(current,slice);
      all[id]={...current,questionStats:merged.questionStats,questionHistory:merged.questionHistory,
        recentResponses:recentAnswers(current.recentResponses,slice.recentResponses)};
    }
  }
  return all;
}

function readAll(): Record<string, AssessmentProgress> {
  if (typeof window === "undefined") return {};
  ensureStorageListener();
  const owner = accountKey();
  if (memoryProgress && historyKey === owner) return memoryProgress;
  historyKey = owner;

  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}") as Record<string, AssessmentProgress>;
    const entries = Object.entries(parsed || {});
    legacyAltfragen = Object.fromEntries(entries.filter(([id]) => personal(id)));
    memoryProgress = owner ? {} : Object.fromEntries(entries.filter(([id]) => !personal(id)));
  } catch {
    legacyAltfragen = {};
    memoryProgress = {};
  }

  if (owner) {
    try {
      const scoped = JSON.parse(window.localStorage.getItem(owner) || "{}") as Record<string, AssessmentProgress>;
      Object.assign(memoryProgress, scoped);
    } catch { /* Other assessments remain available if the personal cache is corrupt. */ }
  }
  return includeMc1History(memoryProgress);
}

// A revision belongs to one signed-in account and one confirmed snapshot.
// Missing revisions are retried after a reload, including pre-existing offline rounds.
export function progressVersions(): Map<string, string> {
  const key = accountKey();
  if (!key) return new Map();
  try {
    const versions = new Map<string, string>(JSON.parse(window.localStorage.getItem(key + ":synced") || "[]"));
    const local = readAll();
    for (const id of versions.keys()) if (!local[id]) versions.delete(id);
    return versions;
  } catch {
    return new Map();
  }
}

function storeVersions(key: string, versions: Map<string, string>) {
  window.localStorage.setItem(key + ":synced", JSON.stringify([...versions]));
}

export function pendingProgressIds(versions = progressVersions()): string[] {
  return accountKey() ? Object.keys(readAll()).filter(id => !versions.has(id)) : [];
}

export function confirmProgress(owner: string, saved: Map<string, { progress: AssessmentProgress; updated_at: string }>) {
  const key = accountKey();
  if (!key || getStoredSession()?.user.id !== owner || !saved.size) return;
  const versions = progressVersions();
  const current = readAll();
  for (const [id, item] of saved) {
    // An answer can change while a request is in flight.
    if (item.updated_at && JSON.stringify(current[id]) === JSON.stringify(item.progress)) {
      versions.set(id, item.updated_at);
    }
  }
  storeVersions(key, versions);
  window.dispatchEvent(new CustomEvent(PROGRESS_CONFIRMED_EVENT));
}

function writeAll(value: Record<string, AssessmentProgress>, changed?: string[]): void {
  if (typeof window === "undefined") return;
  const owner = accountKey();

  // Keep every signed-in history in the same account-scoped cache. Unscoped
  // legacy attempts stay intact on this device. Restore account data from sync.
  if (owner) {
    if (changed?.length) {
      const versions = progressVersions();
      let dirty = false;
      for (const id of changed) if (versions.delete(id)) dirty = true;
      if (dirty) storeVersions(owner, versions);
    }
    window.localStorage.setItem(owner, JSON.stringify(value));
  }
  const general = owner ? value : Object.fromEntries(Object.entries(value).filter(([id]) => !personal(id)));
  if (!owner && (!changed || changed.some((id) => !personal(id)))) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...legacyAltfragen, ...general }));
  }
  historyKey = owner;
  memoryProgress = owner ? value : general;
  if (owner && changed?.length) window.dispatchEvent(new CustomEvent(LOCAL_PROGRESS_SAVED_EVENT));
  window.dispatchEvent(new CustomEvent(PROGRESS_CHANGED_EVENT));
}

export function getProgress(assessmentId: string): AssessmentProgress {
  return cloneProgress(readAll()[assessmentId] || emptyProgress(assessmentId));
}

// Rendering and selection may share this snapshot. Writes replace the affected records.
// Keep getAllProgress() as a defensive deep copy for exports and mutable consumers.
type Snapshot = Readonly<Record<string, AssessmentProgress>>;
let snapshotOwner: Snapshot | undefined;
let split: { medicine: Snapshot; psychology: Snapshot } | undefined;

// An admin can switch areas on the same account. Select from one immutable
// account snapshot, and leave the complete record available to cloud sync.
export function getProgressSnapshot(area: "medicine" | "psychology" = "medicine"): Snapshot {
  const source = readAll();
  if (!split || snapshotOwner !== source) {
    const medicine: Record<string, AssessmentProgress> = {};
    const psychology: Record<string, AssessmentProgress> = {};
    for (const [id, row] of Object.entries(source)) {
      (psychologyId(id) ? psychology : medicine)[id] = row;
    }
    split = { medicine, psychology };
    snapshotOwner = source;
  }
  return split[area];
}

export function getAllProgress(): Record<string, AssessmentProgress> {
  return cloneProgress(readAll());
}

export function saveProgress(progress: AssessmentProgress): void {
  saveProgressBatch([progress]);
}

export function saveProgressBatch(items: AssessmentProgress[], source: "local" | "cloud" = "local") {
  const next = { ...readAll() };
  for (const item of items) next[item.assessmentId] = item;
  if (items.some(item=>isLegacyMc1Series(item.assessmentId))) includeMc1History(next);
  writeAll(next, source === "local" ? items.map(({ assessmentId }) => assessmentId) : undefined);
}

// Keep the ten latest actual responses per question, independent of the 60-round list.
export function mergeQuestionHistory(...sources: (QuestionHistory | undefined)[]): QuestionHistory {
  const history: QuestionHistory = {};
  for (const source of sources) {
    for (const [id, visits] of Object.entries(source || {})) {
      const distinct = new Map([...(history[id] || []), ...visits].map((visit) => [visit.attemptId, visit]));
      history[id] = [...distinct.values()].sort((a, b) =>
        b.completedAt.localeCompare(a.completedAt) || b.attemptId.localeCompare(a.attemptId)).slice(0, 10);
    }
  }
  return history;
}

export function historyFromAttempt(attempt: QuizAttempt): QuestionHistory {
  const history: QuestionHistory = {};
  for (const row of attempt.questionResults || []) {
    const { questionId, answer, points, status, correctStatements } = row;
    if (!answer.selected && Object.keys(answer.kprim || {}).length !== 4) continue;
    history[questionId] = [{ attemptId: attempt.id, completedAt: attempt.completedAt,
      answer, status, points, correctStatements, confidence: row.confidence }];
  }
  return history;
}

export function mergeProgress(local: AssessmentProgress, remote: AssessmentProgress): AssessmentProgress {
  const attempts = [...remote.attempts, ...local.attempts]
    .reduce<QuizAttempt[]>((acc, attempt) => {
      if (!acc.some((item) => item.id === attempt.id)) acc.push(attempt);
      return acc;
    }, [])
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
    .slice(0, 60);

  const questionStats: AssessmentProgress["questionStats"] = {
    ...remote.questionStats
  };

  Object.entries(local.questionStats).forEach(([questionId, localStat]) => {
    const remoteStat = questionStats[questionId];
    if (!remoteStat) {
      questionStats[questionId] = localStat;
      return;
    }

    const localTime = localStat.lastAnsweredAt ? new Date(localStat.lastAnsweredAt).getTime() : 0;
    const remoteTime = remoteStat.lastAnsweredAt ? new Date(remoteStat.lastAnsweredAt).getTime() : 0;
    const review = (localStat.reviewUpdatedAt || "") >= (remoteStat.reviewUpdatedAt || "") ? localStat : remoteStat;
    questionStats[questionId] = {
      ...(localTime >= remoteTime ? localStat : remoteStat),
      firstCorrect: remoteStat.firstCorrect ?? localStat.firstCorrect,
      seen: Math.max(localStat.seen, remoteStat.seen),
      correct: Math.max(localStat.correct, remoteStat.correct),
      wrong: Math.max(localStat.wrong, remoteStat.wrong),
      lastCorrect: localTime >= remoteTime ? localStat.lastCorrect : remoteStat.lastCorrect,
      reviewUpdatedAt: review.reviewUpdatedAt,
      markedForReview: review.reviewUpdatedAt ? review.markedForReview : localStat.markedForReview || remoteStat.markedForReview,
      priority: review.reviewUpdatedAt ? review.priority :
        localStat.priority === "high" || remoteStat.priority === "high" ? "high" : "normal",
      lastAnsweredAt: localTime >= remoteTime ? localStat.lastAnsweredAt : remoteStat.lastAnsweredAt,
      avgTimeSeconds: localTime >= remoteTime ? localStat.avgTimeSeconds : remoteStat.avgTimeSeconds,
      confidence: localTime >= remoteTime ? localStat.confidence : remoteStat.confidence,
      mistakeType: localTime >= remoteTime ? localStat.mistakeType : remoteStat.mistakeType
    };
  });

  const errorTags = { ...remote.errorTags };
  Object.entries(local.errorTags).forEach(([tag, count]) => {
    errorTags[tag] = Math.max(errorTags[tag] || 0, count);
  });

  const latestAttempt = attempts[0];
  const activeSessionClearedAt = newestTimestamp(
    local.activeSessionClearedAt,
    remote.activeSessionClearedAt
  );
  const activeSession = newestActiveSession(local.activeSession, remote.activeSession);
  const clearedAfterSession = activeSessionClearedAt
    && (!activeSession || activeSession.assessmentId?.startsWith("atlas_day_") ||
      Date.parse(activeSessionClearedAt) >= Date.parse(activeSession.lastOpenedAt));

  return {
    assessmentId: local.assessmentId || remote.assessmentId,
    attempts,
    recentResponses: recentAnswers(local.recentResponses,remote.recentResponses),
    ...(local.questionHistory || remote.questionHistory
      ? { questionHistory: mergeQuestionHistory(local.questionHistory, remote.questionHistory) } : {}),
    questionStats,
    bestScore: Math.max(local.bestScore || 0, remote.bestScore || 0),
    lastScore: latestAttempt?.score ?? local.lastScore ?? remote.lastScore ?? null,
    lastAttemptAt: latestAttempt?.completedAt || local.lastAttemptAt || remote.lastAttemptAt,
    errorTags,
    activeSession: clearedAfterSession ? undefined : activeSession,
    activeSessionClearedAt
  };
}

function newestActiveSession(
  local?: ActiveQuizSession,
  remote?: ActiveQuizSession
): ActiveQuizSession | undefined {
  if (!local) return remote;
  if (!remote) return local;
  return new Date(local.lastOpenedAt).getTime() >= new Date(remote.lastOpenedAt).getTime()
    ? local
    : remote;
}

function newestTimestamp(left?: string, right?: string): string | undefined {
  if (!left) return right;
  if (!right) return left;
  return new Date(left).getTime() >= new Date(right).getTime() ? left : right;
}

export function resetProgress(assessmentId: string): void {
  const all = { ...readAll() };
  delete all[assessmentId];
  writeAll(all, [assessmentId]);
  clearReadiness();
}

export function exportProgressJson(): string {
  return JSON.stringify(readAll(), null, 2);
}

export function importProgressJson(text: string): void {
  const parsed = JSON.parse(text) as Record<string, AssessmentProgress>;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Ungültige Fortschrittsdatei.");
  }
  writeAll(parsed, Object.keys(parsed));
  clearReadiness();
}

function defaultQuestionStat(): QuestionStat {
  return {
    seen: 0,
    correct: 0,
    wrong: 0,
    lastCorrect: null,
    markedForReview: false,
    priority: "normal"
  };
}

function recordAnswer(progress: AssessmentProgress, id: string, row: QuizResultRow, completedAt: string, confidence?: QuestionStat["confidence"]) {
  const stat = { ...(progress.questionStats[id] || defaultQuestionStat()) };
  if (!stat.seen) stat.firstCorrect = row.correct;
  Object.assign(stat,afterAnswer(stat,row.correct,confidence,completedAt));
  stat.confidence = confidence;
  stat.seen += 1;
  stat.lastCorrect = row.correct;
  stat.lastAnsweredAt = completedAt;
  if (row.correct) stat.correct += 1;
  else stat.wrong += 1;
  progress.questionStats[id] = stat;
  if (!row.correct) {
    row.question.tags.forEach((tag) => {
      progress.errorTags[tag] = (progress.errorTags[tag] || 0) + 1;
    });
  }
}

// Close the session and persist the round with all its source observations
// in one write. A mixed round never replaces a block's own active session.
export function recordAttempt(
  assessment: Assessment,
  attempt: QuizAttempt,
  rows: QuizResultRow[],
  preserveSession = false,
  onSaved?: (before:Record<string,AssessmentProgress>, after:Record<string,AssessmentProgress>)=>void
): AssessmentProgress {
  // Edits below copy every touched record and stat. The unchanged records
  // can be shared for a point-in-time comparison without cloning all attempts.
  const before = readAll();
  const all = { ...before };
  const touched = new Set<string>();
  function editable(id: string): AssessmentProgress {
    if (!touched.has(id)) {
      const current = all[id] || emptyProgress(id);
      all[id] = { ...current, questionStats: { ...current.questionStats },
        errorTags: { ...current.errorTags } };
      touched.add(id);
    }
    return all[id];
  }
  const progress = editable(assessment.id);
  const visits = historyFromAttempt(attempt);
  const mixed = isMixedRound(assessment.id);
  const sourceVisits: Record<string, QuestionHistory> = {};
  for (const row of rows) {
    const { id, sourceAssessmentId, sourceQuestionId } = row.question;
    if (!isAnswered(row.question,row.answer)) continue;
    if (visits && !visits[id]) continue;
    recordAnswer(progress, id, row, attempt.completedAt, visits[id]?.[0].confidence);
    if (mixed && visits && sourceAssessmentId && sourceQuestionId) {
      const source = editable(sourceAssessmentId);
      recordAnswer(source, sourceQuestionId, row, attempt.completedAt, visits[id]?.[0].confidence);
      (sourceVisits[sourceAssessmentId] ||= {})[sourceQuestionId] = visits[id];
    }
  }
  for (const [id, additions] of Object.entries(sourceVisits)) {
    const source = all[id];
    source.questionHistory = mergeQuestionHistory(source.questionHistory, additions);
    source.recentResponses = recentAnswers(answersIn(additions),source.recentResponses);
  }
  if (!mixed) {
    progress.questionHistory = mergeQuestionHistory(progress.questionHistory, visits);
    progress.recentResponses = recentAnswers(answersIn(visits),progress.recentResponses);
  }
  if (!preserveSession) {
    delete progress.activeSession;
    progress.activeSessionClearedAt = attempt.completedAt;
  }
  progress.attempts = [attempt, ...progress.attempts].slice(0, 60);
  progress.lastScore = attempt.score;
  progress.bestScore = Math.max(progress.bestScore || 0, attempt.score);
  progress.lastAttemptAt = attempt.completedAt;
  writeAll(all, [...touched]);
  onSaved?.(before,all);
  if (!mixed) return progress;
  // In a mixed result, read each history from its single canonical catalogue.
  const questionHistory: QuestionHistory = {};
  for (const { question } of rows) {
    const { sourceAssessmentId, sourceQuestionId } = question;
    if (!sourceAssessmentId || !sourceQuestionId) continue;
    const history = all[sourceAssessmentId]?.questionHistory?.[sourceQuestionId];
    if (history) questionHistory[question.id] = history;
  }
  return { ...progress, questionHistory };
}

export function recordCrossAssessmentQuestionStats(
  rows: QuizResultRow[],
  completedAt: string,
  telemetry: Record<string, {
    sourceAssessmentId: string;
    sourceQuestionId: string;
    timeSeconds: number;
    confidence?: QuestionStat["confidence"];
    mistakeType?: QuestionStat["mistakeType"];
  }>
): string[] {
  const all = { ...readAll() };
  const changed = new Set<string>();

  rows.forEach((row) => {
    const observation = telemetry[row.question.id];
    if (!observation?.sourceAssessmentId || !observation.sourceQuestionId) return;
    const previous = all[observation.sourceAssessmentId];
    const assessmentProgress = previous
      ? { ...previous, questionStats: { ...previous.questionStats }, errorTags: { ...previous.errorTags } }
      : emptyProgress(observation.sourceAssessmentId);
    const stat = { ...(assessmentProgress.questionStats[observation.sourceQuestionId] || defaultQuestionStat()) };
    const previousSeen = stat.seen;
    if (!isAnswered(row.question,row.answer)) return;
    if (!previousSeen) stat.firstCorrect = row.correct;
    Object.assign(stat,afterAnswer(stat,row.correct,observation.confidence,completedAt));
    stat.confidence = observation.confidence;
    assessmentProgress.recentResponses = recentAnswers([{attemptId: `fast-${completedAt}`,
      questionId:observation.sourceQuestionId,completedAt,correct:row.correct}],assessmentProgress.recentResponses);
    assessmentProgress.questionHistory = mergeQuestionHistory(assessmentProgress.questionHistory, {
      [observation.sourceQuestionId]: [{attemptId: `fast-${completedAt}`, completedAt,
        answer: stableAnswer(row.question, row.answer), status: row.status, points: row.points,
        correctStatements: row.correctStatements, confidence: observation.confidence}]
    });
    stat.seen += 1;
    stat.lastCorrect = row.correct;
    stat.lastAnsweredAt = completedAt;
    if (row.correct) stat.correct += 1;
    else stat.wrong += 1;
    if (Number.isFinite(observation.timeSeconds)) {
      stat.avgTimeSeconds = previousSeen > 0 && typeof stat.avgTimeSeconds === "number"
        ? Math.round((stat.avgTimeSeconds * previousSeen + observation.timeSeconds) / stat.seen)
        : Math.round(observation.timeSeconds);
    }
    if (observation.mistakeType) stat.mistakeType = observation.mistakeType;
    assessmentProgress.questionStats[observation.sourceQuestionId] = stat;
    if (!row.correct) {
      row.question.tags.forEach((tag) => {
        assessmentProgress.errorTags[tag] = (assessmentProgress.errorTags[tag] || 0) + 1;
      });
    }
    all[observation.sourceAssessmentId] = assessmentProgress;
    changed.add(observation.sourceAssessmentId);
  });

  if (changed.size) writeAll(all, [...changed]);
  return [...changed];
}

function reviewTimestamp(stat: QuestionStat) {
  const previous = Date.parse(stat.reviewUpdatedAt || "") || 0;
  return new Date(Math.max(Date.now(), previous + 1)).toISOString();
}

export function toggleQuestionReview(assessmentId: string, questionId: string): AssessmentProgress {
  const progress = getProgress(assessmentId);
  const stat = progress.questionStats[questionId] || defaultQuestionStat();
  stat.reviewUpdatedAt = reviewTimestamp(stat);
  stat.markedForReview = !stat.markedForReview;
  progress.questionStats[questionId] = stat;
  saveProgress(progress);
  return progress;
}

export function setQuestionPriority(
  assessmentId: string,
  questionId: string,
  priority: QuestionStat["priority"]
): AssessmentProgress {
  const progress = getProgress(assessmentId);
  const stat = progress.questionStats[questionId] || defaultQuestionStat();
  stat.reviewUpdatedAt = reviewTimestamp(stat);
  stat.priority = priority;
  stat.markedForReview = priority === "high" ? true : stat.markedForReview;
  progress.questionStats[questionId] = stat;
  saveProgress(progress);
  return progress;
}

export function saveActiveQuizSession(
  assessmentId: string,
  session: ActiveQuizSession
): AssessmentProgress {
  const previous = readAll()[assessmentId];
  if (previous?.activeSession === session || (previous?.activeSession && previous.activeSession.lastOpenedAt > session.lastOpenedAt)) return previous;
  if (previous?.activeSessionClearedAt && (assessmentId.startsWith("atlas_day_") ||
    Date.parse(previous.activeSessionClearedAt) >= Date.parse(session.lastOpenedAt))) return previous;
  const progress = { ...(previous || emptyProgress(assessmentId)), activeSession: session };
  delete progress.activeSessionClearedAt;
  saveProgress(progress);
  return progress;
}

// Only discard the draft shown when the user opened the confirmation. A
// cloud refresh or another tab can have updated/replaced it in the meantime.
export function clearActiveQuizSession(assessmentId: string, expected: ActiveQuizSession | undefined): boolean {
  const previous = readAll()[assessmentId];
  const current = previous?.activeSession;
  const daily = assessmentId.startsWith("atlas_day_");
  if (current) {
    if (!expected || expected.assessmentId !== assessmentId || current.assessmentId !== assessmentId ||
      current.roundId !== expected.roundId || current.startedAt !== expected.startedAt ||
      current.lastOpenedAt !== expected.lastOpenedAt) return false;
  } else if (expected || !daily || previous?.activeSessionClearedAt || previous?.attempts.length) {
    return false;
  }

  // Clear through the observed revision, so a newer unseen round from another
  // device survives the merge. A daily grant has a unique ID even before its
  // first autosave and cannot be reused. Its quota is independent of scoring.
  const progress = { ...(previous || emptyProgress(assessmentId)) };
  delete progress.activeSession;
  progress.activeSessionClearedAt = current?.lastOpenedAt || new Date().toISOString();
  saveProgress(progress);
  return true;
}

export function getLatestActiveSession(area: "medicine" | "psychology" = "medicine"): ActiveQuizSession | null {
  return Object.values(getProgressSnapshot(area))
    .map((progress) => progress.activeSession)
    .filter((session): session is ActiveQuizSession => !!session)
    .sort((a, b) => new Date(b.lastOpenedAt).getTime() - new Date(a.lastOpenedAt).getTime())[0] || null;
}

export function reviewQuestionIds(assessment: Assessment): string[] {
  const progress = getProgress(assessment.id);
  const now = Date.now();

  return assessment.questions
    .filter((question) => needsReview(progress.questionStats[question.id], now))
    .sort((a, b) => {
      const left = progress.questionStats[a.id];
      const right = progress.questionStats[b.id];
      return Number(right?.priority === "high") - Number(left?.priority === "high")
        || (right?.wrong || 0) - (left?.wrong || 0);
    })
    .map((question) => question.id);
}

export function countReviewQuestions(
  questionIds: string[],
  progress?: AssessmentProgress
): number {
  if (!progress) return 0;
  const now = Date.now();

  return questionIds.filter((id) => needsReview(progress.questionStats[id],now)).length;
}

function cloneProgress<T>(value: T): T {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function ensureStorageListener(): void {
  if (storageListenerReady || typeof window === "undefined") return;
  storageListenerReady = true;
  window.addEventListener(AUTH_SESSION_CHANGED_EVENT, () => {
    if (accountKey() === historyKey) return;
    memoryProgress = null;
    window.dispatchEvent(new CustomEvent(PROGRESS_CHANGED_EVENT));
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== historyKey && accountKey() === historyKey) return;
    memoryProgress = null;
    window.dispatchEvent(new CustomEvent(PROGRESS_CHANGED_EVENT));
  });
}
