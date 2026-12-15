"use client";

import { authRequest, ensureSession, type CloudUser } from "./supabaseClient";

const key = "atlas_release_5_0_seen";
const seen = new Set<string>();
const saving = new Set<string>();
export const noticeStorageKey = (id:string) => `${key}:${id}`;

function locallySeen(id:string) {
  if (seen.has(id)) return true;
  try { return localStorage.getItem(noticeStorageKey(id))==="1"; }
  catch { return false; }
}

function remember(id:string) {
  seen.add(id);
  try { localStorage.setItem(noticeStorageKey(id),"1"); } catch { /* Keep the memory and account flags. */ }
}

async function sync(id:string) {
  if (saving.has(id)) return;
  saving.add(id);
  try {
    const session=await ensureSession();
    if (session?.user.id!==id) return;
    await authRequest<CloudUser>("user",{
      method:"PUT",
      body:JSON.stringify({data:{[key]:true}})
    },session.access_token);
  } finally { saving.delete(id); }
}

export function pendingRelease(user:CloudUser, version:string) {
  if (!/^5\.[01]\./.test(version)) return null;
  if (user.user_metadata?.[key]===true) {
    remember(user.id);
    return null;
  }
  if (locallySeen(user.id)) {
    void sync(user.id).catch(()=>undefined);
    return null;
  }
  return user.id;
}

export function dismissRelease(id:string) {
  remember(id);
  // The next authenticated load also retries if the account flag did not arrive.
  void sync(id).catch(()=>undefined);
}
