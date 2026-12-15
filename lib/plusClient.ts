"use client";

import { ensureSession } from "./supabaseClient";
import type { DailyStatus } from "./dailyRounds";
import type { Assessment } from "./types";

export type Plan = {mode:"off"|"included"|"loading"|"error"} | {mode:"plus";approved:boolean} | ({mode:"free"} & DailyStatus);
let plan: Plan = {mode:"off"};
export function currentPlan(){ return plan; }
export function publishPlan(value:Plan){ plan=value; }
export const quotasChanged = "atlas-daily-rounds-changed";

export async function plusRequest(data?:object) {
  const session=await ensureSession();
  if (!session) throw new Error("Bitte melde dich erneut an.");
  const response=await fetch("/api/plus",{
    method:data ? "POST":"GET",cache:"no-store",
    headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},
    body:data ? JSON.stringify(data) : undefined
  });
  const result=await response.json();
  if (!response.ok) throw new Error(result.error || "Der Zugang konnte nicht geprüft werden.");
  return result as Plan & {id?:string;assessment?:Assessment};
}
