"use client";

import type { CloudProfile } from "./cloudProgress";
import type { StudyYear } from "./studyProgram";
import { authRequest, ensureSession, getStoredSession, type CloudUser } from "./supabaseClient";

// This notice belongs to the revised catalogue, independently of app releases.
const flag = "atlas_j1_hs2025_revision_seen";
const storageKey = (owner: string) => `${flag}:${owner}`;
const seen = new Set<string>();
const unsynced = new Set<string>();
const saving = new Set<string>();

function locallySeen(owner: string) {
  if (seen.has(owner)) return true;
  try { return localStorage.getItem(storageKey(owner)) === "1"; }
  catch { return false; }
}

export { locallySeen as firstYearRevisionSeen };

function remember(owner: string) {
  seen.add(owner);
  try { localStorage.setItem(storageKey(owner), "1"); }
  catch { /* The in-memory and account flags are independent of browser storage. */ }
}

async function sync(owner: string) {
  if (!unsynced.has(owner) || saving.has(owner)) return;
  saving.add(owner);
  try {
    const session = await ensureSession();
    const current = getStoredSession();
    if (session?.user.id !== owner || current?.user.id !== owner || current.access_token !== session.access_token) return;
    const user = await authRequest<CloudUser>("user", {
      method: "PUT", keepalive: true,
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
      body: JSON.stringify({ data: { [flag]: true } })
    }, session.access_token);
    if (user.id === owner && getStoredSession()?.user.id === owner && user.user_metadata?.[flag] === true)
      unsynced.delete(owner);
  } catch {
    // Retry when back online or on the next authenticated load.
  } finally { saving.delete(owner); }
}

export function pendingFirstYearRevision(user: CloudUser | null, profile: CloudProfile | null, year: StudyYear | null) {
  const settings = user?.user_metadata?.atlas_study_settings;
  if (!user?.id || user.id !== getStoredSession()?.user.id || user.id !== profile?.id ||
      profile.role !== "student" || profile.study_year !== 1 || year !== "year1" ||
      !settings || typeof settings !== "object" || !("studyYear" in settings) || settings.studyYear !== "year1") return null;
  if (user.user_metadata?.[flag] === true) {
    remember(user.id);
    unsynced.delete(user.id);
    return null;
  }
  if (!locallySeen(user.id)) return user.id;
  unsynced.add(user.id);
  void sync(user.id);
  return null;
}

export function acknowledgeFirstYearRevision(owner: string) {
  if (getStoredSession()?.user.id !== owner || locallySeen(owner)) return;
  remember(owner);
  unsynced.add(owner);
  void sync(owner);
}

export function watchFirstYearRevision(owner: string, close: () => void) {
  const retry = () => { if (getStoredSession()?.user.id === owner) void sync(owner); };
  const recheck = () => { if (locallySeen(owner)) close(); };
  function changed(event: StorageEvent) {
    if (event.key !== storageKey(owner) || event.newValue !== "1") return;
    seen.add(owner);
    close();
  }
  window.addEventListener("online", retry);
  window.addEventListener("storage", changed);
  // A tab can miss a dismissal before it subscribed or while in the back/forward cache.
  window.addEventListener("pageshow", recheck);
  recheck();
  return () => {
    window.removeEventListener("online", retry);
    window.removeEventListener("storage", changed);
    window.removeEventListener("pageshow", recheck);
  };
}
