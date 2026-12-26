"use client";
import { ensureSession, getStoredSession, type CloudSession } from "./supabaseClient";

export type MemberStatus = { ari?: { defaultOn: boolean; owner: string } | null; role: "admin" | "student"; closeCircle: boolean; freePlus?: boolean; heartBadge?: boolean; priority: boolean };
const pending = new Map<string,Promise<MemberStatus|null>>();
export async function syncMemberSession(): Promise<MemberStatus | null> {
  const session = await ensureSession();
  if (session?.access_token!==getStoredSession()?.access_token) return null;
  const key=session?.access_token || "";
  const previous=pending.get(key);
  if(previous)return previous;
  const request=read(session).finally(()=>pending.delete(key));
  pending.set(key,request);
  return request;
}
async function read(session:CloudSession|null): Promise<MemberStatus|null> {
  if (!session) {
    await fetch("/api/maintenance/member", { method: "DELETE" });
    return null;
  }
  const response = await fetch("/api/maintenance/member", {
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
    method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store"
  });
  if (!response.ok || getStoredSession()?.access_token!==session.access_token) return null;
  const status = await response.json();
  if (getStoredSession()?.access_token !== session.access_token) return null;
  if (typeof status?.ari?.defaultOn !== "boolean") return { ...status, ari: null };
  return { ...status, ari: { defaultOn: status.ari.defaultOn, owner: session.user.id } };
}
