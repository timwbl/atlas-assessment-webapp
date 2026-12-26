"use client";

import { ensureSession, getStoredSession, restRequest, type CloudSession } from "./supabaseClient";
import {
  confirmProgress, getAllProgress, getProgress, mergeProgress, pendingProgressIds,
  progressVersions, saveProgressBatch
} from "./progressStore";
import type { AssessmentProgress } from "./types";

type Revision = { assessment_id: string; updated_at: string };
type Row = Revision & { progress: AssessmentProgress };
type Scope = "all" | "pending" | string[];

const revisionFields = "assessment_id,updated_at";
const pageSize = 500;
const batchSize = 24;
let tail = Promise.resolve();
let resetVersion = 0;

// Keep manual, quiz and background writes in order. A failed request must never block retries.
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = tail.then(work);
  tail = next.then(() => undefined, () => undefined);
  return next;
}

function userFilter(session: CloudSession) {
  return `user_id=eq.${encodeURIComponent(session.user.id)}`;
}

function request<T>(session: CloudSession, query: string, init: RequestInit = {}) {
  return restRequest<T>(`user_progress?${query}`, {
    cache: "no-store",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
    ...init
  }, session.access_token);
}

async function changedIds(session: CloudSession) {
  // An idle check only transfers IDs and timestamps, never complete answer histories.
  const versions = progressVersions();
  const ids = new Set(pendingProgressIds(versions));
  for (let offset = 0; ; offset += pageSize) {
    const page = await request<Revision[]>(session,
      `select=${revisionFields}&${userFilter(session)}&order=assessment_id.asc&limit=${pageSize}&offset=${offset}`);
    for (const row of page) {
      if (versions.get(row.assessment_id) !== row.updated_at) ids.add(row.assessment_id);
    }
    if (page.length < pageSize) return [...ids];
  }
}

// Postgres JSONB reorders object keys. Treat equal histories as clean on first sync.
function sameHistory(item: AssessmentProgress, remote: AssessmentProgress) {
  if (item.activeSession?.lastOpenedAt !== remote.activeSession?.lastOpenedAt
    || item.activeSessionClearedAt !== remote.activeSessionClearedAt
    || item.lastAttemptAt !== remote.lastAttemptAt) return false;
  return canonical(item) === canonical({ recentResponses: [], ...remote });
}

function canonical(item: AssessmentProgress) {
  return JSON.stringify(item, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
}

async function syncBatch(session: CloudSession, ids: string[], current: () => boolean) {
  const filter = ids.map(id => encodeURIComponent(JSON.stringify(id))).join(",");
  const records = await request<Row[]>(session,
    `select=${revisionFields},progress&${userFilter(session)}&assessment_id=in.(${filter})`);
  if (!current()) return [];
  const remote = new Map(records.map(row => [row.assessment_id, row]));
  const pending = new Set(pendingProgressIds());
  const confirmed = new Map<string, Row>();
  const uploads = new Map<string, Row>();
  const updates: AssessmentProgress[] = [];
  for (const id of ids) {
    const row = remote.get(id);
    if (!row && !pending.has(id)) continue;
    const local = getProgress(id);
    const progress = row ? mergeProgress(local, row.progress) : local;
    if (JSON.stringify(progress) !== JSON.stringify(local)) updates.push(progress);
    if (row && (!pending.has(id) || sameHistory(progress, row.progress))) {
      confirmed.set(id, { ...row, progress });
    } else {
      // Always advance the revision, even with coarse timers or clock skew across devices.
      const next = Math.max(Date.now(), row ? Date.parse(row.updated_at) + 1 : 0);
      uploads.set(id, { assessment_id: id, progress, updated_at: new Date(next).toISOString() });
    }
  }
  if (updates.length) saveProgressBatch(updates, "cloud");
  const owner = session.user.id;
  confirmProgress(owner, confirmed);
  if (!uploads.size || !current()) return [];

  // Do not overwrite a newer answer from another device between the read and write.
  // Missing rows are inserted as a batch. Existing rows must match the version read.
  const additions = [...uploads.values()].filter(row => !remote.has(row.assessment_id));
  const changes = [...uploads.values()].filter(row => remote.has(row.assessment_id));
  const saved: Revision[] = [];
  if (additions.length) {
    saved.push(...await request<Revision[]>(session, `select=${revisionFields}&on_conflict=user_id,assessment_id`, {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify(additions.map(row => ({ user_id: owner, ...row })))
    }));
  }
  for (let start = 0; start < changes.length && current(); start += 4) {
    const responses = await Promise.all(changes.slice(start, start + 4).map(row => {
      const previous = remote.get(row.assessment_id)!;
      return request<Revision[]>(session, `select=${revisionFields}&${userFilter(session)}` +
        `&assessment_id=eq.${encodeURIComponent(row.assessment_id)}&updated_at=eq.${encodeURIComponent(previous.updated_at)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ progress: row.progress, updated_at: row.updated_at })
      });
    }));
    saved.push(...responses.flat());
  }
  if (!current()) return [];
  confirmProgress(owner, new Map(saved.map(row => [row.assessment_id, {
    ...row, progress: uploads.get(row.assessment_id)!.progress
  }])));
  const written = new Set(saved.map(row => row.assessment_id));
  return [...uploads.keys()].filter(id => !written.has(id));
}

function synchronize(scope: Scope): Promise<boolean> {
  const owner = getStoredSession()?.user.id;
  if (!owner) return Promise.resolve(false);
  const version = resetVersion;
  const current = () => version === resetVersion && getStoredSession()?.user.id === owner;
  return enqueue(async () => {
    if (!current()) return false;
    if (scope === "pending" && !pendingProgressIds().length) return true;
    const session = await ensureSession();
    if (!session || session.user.id !== owner || !current()) return false;
    const ids = scope === "all" ? await changedIds(session)
      : scope === "pending" ? pendingProgressIds() : [...new Set(scope)];
    for (let i = 0; i < ids.length && current(); i += batchSize) {
      const conflicts = await syncBatch(session, ids.slice(i, i + batchSize), current);
      if (current() && conflicts.length && (await syncBatch(session, conflicts, current)).length) {
        throw new Error("Der Lernstand hat sich geändert. ATLAS versucht den Abgleich erneut.");
      }
    }
    return current();
  });
}

// Share the foreground revision check across the shell and the round entry.
// A direct start must not write a fresh session while the old one is arriving.
let foreground:{owner:string;task:Promise<boolean>}|undefined;
export function refreshCloudProgress(pendingOnly = false) {
  if(pendingOnly) return synchronize("pending");
  const owner=getStoredSession()?.user.id || "";
  if(foreground?.owner===owner)return foreground.task;
  const task=synchronize("all").finally(()=>{
    if(foreground?.task===task)foreground=undefined;
  });
  foreground={owner,task};
  return task;
}

export async function waitForInitialProgress() {
  if(foreground?.owner && foreground.owner===getStoredSession()?.user.id)
    await foreground.task.catch(()=>false);
}

export async function syncAllProgress() {
  if (!await synchronize("all")) throw new Error("Abgleich ausstehend. Bitte prüfe deine Anmeldung.");
  return getAllProgress();
}

export function syncAssessmentProgress(assessmentId: string, sourceIds: string[] = []) {
  return synchronize([assessmentId, ...sourceIds]);
}

// A resume link may be opened before the initial cloud refresh on another device.
// Never initialise a fresh session over an as-yet-unloaded saved round.
export async function findSavedRound(assessmentId: string) {
  const owner = getStoredSession()?.user.id;
  if (owner && navigator.onLine) {
    // A locally saved round can be older than the same round on another
    // device. Opening it now would timestamp the old answers as the newest.
    await waitForInitialProgress();
    if (!getProgress(assessmentId).activeSession && owner===getStoredSession()?.user.id) await syncAssessmentProgress(assessmentId);
  }
  if (getStoredSession()?.user.id !== owner) return;
  return getProgress(assessmentId).activeSession;
}

export async function resetCloudProgress(assessmentId: string) {
  const owner = getStoredSession()?.user.id;
  if (!owner) return;
  resetVersion++;
  await enqueue(async () => {
    const session = await ensureSession();
    if (!session || session.user.id !== owner || getStoredSession()?.user.id !== owner) return;
    await request(session, `${userFilter(session)}&assessment_id=eq.${encodeURIComponent(assessmentId)}`, {
      method: "DELETE"
    });
  });
}
