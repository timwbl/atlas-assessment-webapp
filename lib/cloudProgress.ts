"use client";

import {
  authRequest,
  ensureSession,
  getEmailConfirmationRedirectUrl,
  getStoredSession,
  isInvalidSessionError,
  isSupabaseConfigured,
  restRequest,
  saveSession,
  setSessionPersistence,
  toCloudSession,
  type AuthSessionResponse,
  type CloudSession,
  type CloudUser
} from "./supabaseClient";
import {
  getAllProgress,
  getProgress,
  mergeProgress,
  mergeProgressMap,
  saveAllProgress,
  saveProgressBatch
} from "./progressStore";
import type { AssessmentProgress } from "./types";
import type { UserStudySettings } from "./studyProgram";

export type CloudProfile = {
  id: string;
  email: string;
  display_name: string | null;
  role: "student" | "admin";
  created_at: string;
  last_seen_at: string | null;
  study_year: number | null;
  close_circle: boolean;
  atlas_plus_free: boolean;
};

export type SignUpResult = {
  user: CloudUser | null;
  requiresEmailConfirmation: boolean;
};

type ProgressRecord = {
  user_id: string;
  assessment_id: string;
  progress: AssessmentProgress;
  updated_at: string;
};

let activeProgressResets = 0;
let progressResetVersion = 0;

export function cloudSyncAvailable(): boolean {
  return isSupabaseConfigured();
}

export async function getCurrentUser(): Promise<CloudUser | null> {
  const session = await ensureSession();
  if (!session) return null;

  try {
    const user = await authRequest<CloudUser>("user", { method: "GET" }, session.access_token);
    return user;
  } catch (error) {
    if (isInvalidSessionError(error)) saveSession(null);
    return null;
  }
}

export async function signInWithPassword(email: string, password: string, remember = true): Promise<CloudUser> {
  setSessionPersistence(remember);
  const response = await authRequest<AuthSessionResponse>("token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  const session = toCloudSession(response);
  saveSession(session, remember);
  await upsertCurrentProfile(session.user).catch(() => undefined);
  return session.user;
}

export async function signUpWithPassword(
  email: string,
  password: string,
  displayName: string,
  remember = true
): Promise<SignUpResult> {
  const name = displayName.trim();
  if (!name) throw new Error("Bitte gib deinen Namen ein.");
  setSessionPersistence(remember);
  const redirectTo = getEmailConfirmationRedirectUrl();

  const response = await authRequest<Partial<AuthSessionResponse> & { user?: CloudUser }>(
    `signup?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
      data: { name }
    })
    }
  );

  if (response.access_token && response.user) {
    const session = toCloudSession(response as AuthSessionResponse);
    saveSession(session);
    await upsertCurrentProfile({ ...session.user, user_metadata: { ...(session.user.user_metadata || {}), name } });
    return { user: session.user, requiresEmailConfirmation: false };
  }

  return {
    user: response.user || null,
    requiresEmailConfirmation: true
  };
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const redirectTo = getEmailConfirmationRedirectUrl();
  await authRequest(
    `resend?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "POST",
      body: JSON.stringify({
        type: "signup",
        email
      })
    }
  );
}

export async function signOut(): Promise<void> {
  const session = getStoredSession();
  if (session) {
    await authRequest("logout", { method: "POST" }, session.access_token).catch(() => undefined);
  }
  saveSession(null);
  await fetch("/api/maintenance/member", { method: "DELETE" }).catch(() => undefined);
}

export async function upsertCurrentProfile(user: CloudUser): Promise<CloudProfile> {
  const metadataName = typeof user.user_metadata?.name === "string"
    ? user.user_metadata.name.trim()
    : "";
  const select = "id,email,display_name,role,created_at,last_seen_at,study_year,close_circle,atlas_plus_free";
  const existing = await restRequest<CloudProfile[]>(
    `profiles?select=${select}&id=eq.${encodeURIComponent(user.id)}&limit=1`
  );

  const current = existing[0];
  const profile: Record<string, string> = {
    email: user.email || "",
    last_seen_at: new Date().toISOString()
  };
  if (!current?.display_name?.trim() && metadataName) profile.display_name = metadataName;

  const data = current
    ? await restRequest<CloudProfile[]>(
      `profiles?id=eq.${encodeURIComponent(user.id)}&select=${select}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(profile)
      }
    )
    : await restRequest<CloudProfile[]>(
      `profiles?select=${select}`,
      {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify([{ id: user.id, ...profile }])
      }
    );
  if (!data[0]) throw new Error("Profil konnte nicht gespeichert werden.");
  return data[0];
}

export async function updateCurrentProfileName(displayName: string): Promise<CloudProfile> {
  const name = displayName.trim();
  if (!name) throw new Error("Bitte gib deinen Namen ein.");
  const session = await ensureSession();
  if (!session) throw new Error("Nicht angemeldet.");

  const updatedUser = await authRequest<CloudUser>("user", {
    method: "PUT",
    body: JSON.stringify({ data: { name } })
  }, session.access_token);
  saveSession({ ...session, user: updatedUser });

  const data = await restRequest<CloudProfile[]>("profiles?on_conflict=id&select=id,email,display_name,role,created_at,last_seen_at,study_year,close_circle,atlas_plus_free", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify([{
      id: updatedUser.id,
      email: updatedUser.email || "",
      display_name: name,
      last_seen_at: new Date().toISOString()
    }])
  });
  if (!data[0]) throw new Error("Name konnte nicht gespeichert werden.");
  return data[0];
}

export async function updateCurrentUserStudySettings(settings: UserStudySettings): Promise<CloudUser | null> {
  const session = await ensureSession();
  if (!session) return null;
  const updatedUser = await authRequest<CloudUser>("user", {
    method: "PUT",
    body: JSON.stringify({ data: { atlas_study_settings: settings } })
  }, session.access_token);
  saveSession({ ...session, user: updatedUser });
  return updatedUser;
}

export async function getCurrentProfile(currentUser?: CloudUser): Promise<CloudProfile | null> {
  const user = currentUser || await getCurrentUser();
  if (!user) return null;
  const rows = await restRequest<CloudProfile[]>(
    `profiles?select=id,email,display_name,role,created_at,last_seen_at,study_year,close_circle,atlas_plus_free&id=eq.${encodeURIComponent(user.id)}`
  );
  return rows[0] || upsertCurrentProfile(user);
}

export async function pullCloudProgress(): Promise<Record<string, AssessmentProgress>> {
  const session = await ensureSession();
  return session ? readCloudProgress(session) : {};
}

async function readCloudProgress(session: CloudSession): Promise<Record<string, AssessmentProgress>> {
  const rows = await restRequest<Array<Pick<ProgressRecord, "assessment_id" | "progress">>>(
    `user_progress?select=assessment_id,progress&user_id=eq.${encodeURIComponent(session.user.id)}&order=assessment_id.asc`,
    { cache: "no-store" },
    session.access_token
  );

  return rows.reduce<Record<string, AssessmentProgress>>((acc, record) => {
    acc[record.assessment_id] = record.progress;
    return acc;
  }, {});
}

export async function refreshCloudProgress(): Promise<void> {
  if (activeProgressResets) return;
  const resetVersion = progressResetVersion;
  const session = await ensureSession();
  if (!session) return;

  const remote = await readCloudProgress(session);
  if (getStoredSession()?.user.id !== session.user.id || resetVersion !== progressResetVersion) return;
  mergeProgressMap(remote);
}

export async function syncAllProgress(): Promise<Record<string, AssessmentProgress>> {
  const user = await getCurrentUser();
  if (!user) return getAllProgress();

  const remote = await pullCloudProgress();
  if (getStoredSession()?.user.id !== user.id) return getAllProgress();
  const merged = mergeProgressMap(remote);
  await pushAllProgress(merged, user.id);
  return merged;
}

export async function pushAllProgress(progress = getAllProgress(), owner = getStoredSession()?.user.id): Promise<void> {
  const user = await getCurrentUser();
  if (!user || user.id !== owner) return;

  const rows = Object.values(progress).map((item) => ({
    user_id: user.id,
    assessment_id: item.assessmentId,
    progress: item,
    updated_at: new Date().toISOString()
  }));

  if (!rows.length) return;
  await restRequest("user_progress?on_conflict=user_id,assessment_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows)
  });
}

export async function syncAssessmentProgress(assessmentId: string, sourceIds: string[] = []): Promise<boolean> {
  const owner = getStoredSession()?.user.id;
  const resetVersion = progressResetVersion;
  const session = await ensureSession();
  if (!session || session.user.id !== owner || activeProgressResets) return false;
  const ids = [...new Set([assessmentId, ...sourceIds])];
  const filter = ids.length === 1
    ? `eq.${encodeURIComponent(assessmentId)}`
    : `in.(${ids.map((id) => encodeURIComponent(JSON.stringify(id))).join(",")})`;
  const records = await restRequest<Array<Pick<ProgressRecord, "assessment_id" | "progress">>>(
    `user_progress?select=assessment_id,progress&user_id=eq.${encodeURIComponent(owner)}&assessment_id=${filter}`,
    { cache: "no-store" }, session.access_token
  );
  if (getStoredSession()?.user.id !== owner || resetVersion !== progressResetVersion) return false;
  const remote = new Map(records.map((record) => [record.assessment_id, record.progress]));
  const merged = ids.map((id) => {
    const local = getProgress(id);
    const previous = remote.get(id);
    return previous ? mergeProgress(local, previous) : local;
  });
  saveProgressBatch(merged);
  await restRequest("user_progress?on_conflict=user_id,assessment_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(merged.map((progress) => ({
      user_id: owner, assessment_id: progress.assessmentId, progress, updated_at: new Date().toISOString()
    })))
  }, session.access_token);
  return getStoredSession()?.user.id === owner;
}

export async function resetCloudProgress(assessmentId: string): Promise<void> {
  progressResetVersion += 1;
  activeProgressResets += 1;
  try {
    const user = await getCurrentUser();
    if (!user) return;
    await restRequest(
      `user_progress?user_id=eq.${encodeURIComponent(user.id)}&assessment_id=eq.${encodeURIComponent(assessmentId)}`,
      { method: "DELETE" }
    );
  } finally {
    activeProgressResets -= 1;
  }
}

export async function replaceLocalProgressFromCloud(): Promise<Record<string, AssessmentProgress>> {
  const remote = await pullCloudProgress();
  saveAllProgress(remote);
  return remote;
}

export async function setProfileAccess(
  userId: string, field: "close_circle" | "atlas_plus_free", enabled: boolean
): Promise<void> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") throw new Error("Admin-Zugang erforderlich.");
  const rows = await restRequest<Pick<CloudProfile, "id" | typeof field>[]>(
    `profiles?id=eq.${encodeURIComponent(userId)}&select=id,${field}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ [field]: enabled })
    }
  );
  if (rows.length !== 1 || rows[0].id !== userId || rows[0][field] !== enabled) {
    throw new Error("Die Freigabe konnte nicht gespeichert werden. Bitte lade das Konto neu.");
  }
  window.dispatchEvent(new Event("atlas-membership-changed"));
}
