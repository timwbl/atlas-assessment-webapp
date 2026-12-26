"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { lastReadiness, saveReadiness, type ReadinessOverview } from "@/lib/readinessPreview";
import { accessGeneration, subscribeToAccess } from "@/lib/readinessCatalog";
import { currentPlan } from "@/lib/plusClient";
import { getStoredSession, restRequest } from "@/lib/supabaseClient";
import { useUserStudyContext } from "./study/UserStudyProvider";

// Only while a mixed preview is waiting for the protected index. Ask for
// one status field in parallel. Never reuse this check to load questions.
const checks = new Map<string, Promise<boolean>>();
function checkPreview(owner: string, key: string, admin: boolean) {
  const existing = checks.get(key);
  if (existing) return existing;
  const path =
    (admin ? "profiles?select=role&id=eq." : "altfragen_access_requests?select=status&user_id=eq.") +
    encodeURIComponent(owner) +
    "&limit=1";
  const pending = restRequest<{ status?: string; role?: string }[]>(path, {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  })
    .then((rows) => Array.isArray(rows) && (admin ? rows[0]?.role === "admin" : rows[0]?.status === "approved"))
    .catch(() => false)
    .finally(() => checks.delete(key));
  checks.set(key, pending);
  return pending;
}

// Display aggregates only. No intermediate practice-only value is ever
// promoted to a total while a second source is pending or unavailable.
export function useReadinessPreview(
  owner: string,
  scope: string,
  data: ReadinessOverview | null,
  pending: boolean,
  access?: boolean,
) {
  const revision = useSyncExternalStore(subscribeToAccess, accessGeneration, () => 0);
  const { profile } = useUserStudyContext();
  const admin = profile?.id === owner && profile.role === "admin";
  const [checked, setChecked] = useState("");
  const cached = pending && scope ? lastReadiness(owner, scope) : null;
  const plan = currentPlan();
  const key = JSON.stringify([owner, scope, revision, admin]);
  const check =
    !!cached?.sources.past.total && access === undefined && (plan.mode === "off" || plan.mode === "included");
  useEffect(() => {
    if (!check) {
      setChecked("");
      return;
    }
    let live = true;
    void checkPreview(owner, JSON.stringify([owner, revision, admin]), admin).then((ok) => {
      if (live && ok && getStoredSession()?.user.id === owner) setChecked(key);
    });
    return () => {
      live = false;
    };
  }, [check, owner, key, revision, admin]);
  useEffect(() => {
    if (!pending && data) saveReadiness(owner, scope, data.totals.total ? data : null);
  }, [owner, scope, data, pending]);
  if (!cached) return null;
  if (access === true && !cached.sources.past.total) return null;
  const session = getStoredSession();
  if (!session || (session.expires_at && session.expires_at * 1000 <= Date.now())) return null;
  if (cached.sources.past.total) {
    if (access === false || plan.mode === "free" || plan.mode === "loading" || plan.mode === "error")
      return null;
    if (plan.mode === "plus" ? !plan.approved : access !== true && !(check && checked === key)) return null;
  }
  return cached;
}
