"use client";

import { useEffect } from "react";
import { cloudSyncAvailable, refreshCloudProgress } from "@/lib/cloudProgress";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";

const REFRESH_INTERVAL_MS = 60_000;
const MIN_REFRESH_GAP_MS = 2_000;

export function CloudProgressSync() {
  useEffect(() => {
    if (!cloudSyncAvailable()) return;

    let refreshing = false;
    let lastRefreshAt = 0;
    let lastUserId: string | undefined;

    async function refresh() {
      if (refreshing || document.visibilityState !== "visible" || !navigator.onLine) return;
      const userId = getStoredSession()?.user.id;
      const now = Date.now();
      if (!userId || (userId === lastUserId && now - lastRefreshAt < MIN_REFRESH_GAP_MS)) return;

      refreshing = true;
      lastRefreshAt = now;
      lastUserId = userId;
      try {
        await refreshCloudProgress();
      } catch {
        // A later foreground event or the interval will retry.
      } finally {
        refreshing = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    };
  }, []);

  return null;
}
