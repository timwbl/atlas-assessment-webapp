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
  type CloudUser
} from "./supabaseClient";
import type { UserStudySettings } from "./studyProgram";

export { refreshCloudProgress, syncAllProgress, syncAssessmentProgress, resetCloudProgress } from "./progressSync";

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
  atlas_supporter: boolean;
};

export type SignUpResult = {
  user: CloudUser | null;
  requiresEmailConfirmation: boolean;
};

export function cloudSyncAvailable(): boolean {
  return isSupabaseConfigured();
}

// Coalesce concurrent reads only. A settled role or user is never an authority
// for a subsequent request, or for a replacement session of the same account.
const lookupTimeout = () => typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined;
const users=new Map<string,Promise<CloudUser|null>>();
const profiles=new Map<string,Promise<CloudProfile|null>>();

export async function getCurrentUser(): Promise<CloudUser | null> {
  const session=await ensureSession();
  if (!session) return null;
  const token=session.access_token;
  const active=()=>getStoredSession()?.access_token===token;
  const pending=users.get(token);
  if(pending)return pending;
  const request=authRequest<CloudUser>("user", { method:"GET", signal: lookupTimeout() },token)
    .then(user=>active() && user.id===session.user.id ? user:null)
    .catch(error=>{
      if(active() && isInvalidSessionError(error))saveSession(null);
      return null;
    }).finally(()=>users.delete(token));
  users.set(token,request);
  return request;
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
  remember = true,
  psychology = false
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
      data: { name, ...(psychology ? {atlas_registration:"psychology"} : {}) }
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
  const select = "id,email,display_name,role,created_at,last_seen_at,study_year,close_circle,atlas_plus_free,atlas_supporter";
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
  if (getStoredSession()?.user.id !== session.user.id) throw new Error("Konto gewechselt.");

  const data = await restRequest<CloudProfile[]>("profiles?on_conflict=id&select=id,email,display_name,role,created_at,last_seen_at,study_year,close_circle,atlas_plus_free,atlas_supporter", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify([{
      id: updatedUser.id,
      email: updatedUser.email || "",
      display_name: name,
      last_seen_at: new Date().toISOString()
    }])
  }, session.access_token);
  if (!data[0]) throw new Error("Name konnte nicht gespeichert werden.");
  const current = getStoredSession();
  if (current?.user.id !== session.user.id) throw new Error("Konto gewechselt.");
  saveSession({ ...current, user: updatedUser });
  return data[0];
}

// A separate versioned field lets Supabase merge the preference without
// replacing a semester or re-running the session gate during a live question.
export async function saveAriPreference(owner: string, ariEnabled: boolean) {
  const session = await ensureSession();
  if (!session || session.user.id !== owner || getStoredSession()?.access_token !== session.access_token)
    throw new Error("Konto gewechselt");
  const saved = await authRequest<CloudUser>("user", {
    method: "PUT", signal: lookupTimeout(),
    body: JSON.stringify({ data: { atlas_ari: { version: 1, ariEnabled } } })
  }, session.access_token);
  const choice = saved.user_metadata?.atlas_ari as { version?: number; ariEnabled?: boolean } | undefined;
  if (saved.id !== owner || getStoredSession()?.user.id !== owner ||
      choice?.version !== 1 || choice.ariEnabled !== ariEnabled) throw new Error("Abgleich ausstehend");
}

export async function updateCurrentUserStudySettings(settings: UserStudySettings): Promise<CloudUser | null> {
  const session = await ensureSession();
  if (!session) return null;
  const updatedUser = await authRequest<CloudUser>("user", {
    method: "PUT",
    body: JSON.stringify({ data: { atlas_study_settings: settings } })
  }, session.access_token);
  const current = getStoredSession();
  if (current?.user.id !== session.user.id) return null;
  saveSession({ ...current, user: updatedUser });
  return updatedUser;
}

// A stored session can start the same authenticated GET while Auth validates it.
// Do not use its role, return the record or create a missing profile until
// the authenticated user and the exact token both match the request.
export async function getCurrentProfile(currentUser?: CloudUser, confirmation?: Promise<CloudUser|null>): Promise<CloudProfile | null> {
  const user = currentUser || await getCurrentUser();
  if (!user) return null;
  const session=await ensureSession();
  if(!session || user.id!==session.user.id)return null;
  const token=session.access_token;
  const prior=profiles.get(token);
  if(prior)return prior;
  const request=restRequest<CloudProfile[]>(
    `profiles?select=id,email,display_name,role,created_at,last_seen_at,study_year,close_circle,atlas_plus_free,atlas_supporter&id=eq.${encodeURIComponent(user.id)}`,
    {signal: lookupTimeout()},token
  ).then(async rows=>{
    const verified=confirmation ? await confirmation : user;
    if(!verified || verified.id!==user.id || getStoredSession()?.access_token!==token)return null;
    return rows.length ? (rows[0].id===verified.id?rows[0]:null) : upsertCurrentProfile(verified);
  }).finally(()=>profiles.delete(token));
  profiles.set(token,request);
  return request;
}

export async function setProfileAccess(
  userId: string, field: "close_circle" | "atlas_plus_free" | "atlas_supporter", enabled: boolean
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
