"use client";

import { ensureSession, type CloudSession } from "./supabaseClient";
import type { DailyStatus } from "./dailyRounds";
import type { Assessment } from "./types";

export type Plan = {mode:"off"|"included"|"loading"|"error"} | {mode:"plus";approved:boolean} | ({mode:"free"} & DailyStatus);
let plan: Plan = {mode:"off"};
export function currentPlan(){ return plan; }
export const PLAN_CHANGED_EVENT = "atlas-plan-changed";
export function publishPlan(value:Plan){
  const changed=plan.mode!==value.mode || (value.mode==="plus" && plan.mode==="plus" && value.approved!==plan.approved);
  plan=value;
  if(changed && typeof window!=="undefined") window.dispatchEvent(new Event(PLAN_CHANGED_EVENT));
}
export const quotasChanged = "atlas-daily-rounds-changed";

// One matching GET can be handed over by AtlasAccountGate. Misses and network
// failures fall back to the regular fetch. HTTP errors are handled as usual.
export function initialStudyRequest(path: string, session: CloudSession | null) {
  if (!session || typeof window === "undefined") return;
  const host = window as Window & {
    __atlasLaunch?: (path: string, owner: string, token: string) => Promise<Response | null> | undefined;
  };
  if (typeof host.__atlasLaunch === "function") return host.__atlasLaunch(path, session.user.id, session.access_token);
}

export async function plusRequest(data?:object) {
  const session=await ensureSession();
  if (!session) throw new Error("Bitte melde dich erneut an.");
  const early = data ? null : await initialStudyRequest("/api/plus",session);
  const response=early ?? await fetch("/api/plus",{
    method:data ? "POST":"GET",cache:"no-store",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
    headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},
    body:data ? JSON.stringify(data) : undefined
  });
  const result=await response.json();
  if (!response.ok) throw new Error(result.error || "Der Zugang konnte nicht geprüft werden.");
  return result as Plan & {id?:string;assessment?:Assessment};
}
