"use client";

import { useEffect } from "react";
import { cloudSyncAvailable, refreshCloudProgress } from "@/lib/cloudProgress";
import { LOCAL_PROGRESS_SAVED_EVENT } from "@/lib/progressStore";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";

const REFRESH_INTERVAL_MS = 60_000;
const SAVE_DELAY_MS = 3_000;
const MIN_REFRESH_GAP_MS = 2_000;

export function CloudProgressSync() {
  useEffect(() => {
    if (!cloudSyncAvailable()) return;

    let saveTimer: number | undefined;
    let refreshing = false;
    let leaving = false;
    let lastRefreshAt = 0;
    let lastUserId: string | undefined;

    function available() {
      return document.visibilityState === "visible" && navigator.onLine && !!getStoredSession();
    }

    // Only local edits trigger this timer. Applying a cloud result cannot loop.
    function scheduleSave() {
      window.clearTimeout(saveTimer);
      if (!available()) return;
      saveTimer = window.setTimeout(() => {
        if (available()) void refreshCloudProgress(true).catch(() => undefined);
      }, SAVE_DELAY_MS);
    }

    // WebKit sends pagehide before visibilitychange on reload. A network
    // request started by the dying document can no longer pass preflight.
    // QuizEngine flushes synchronously and the next page resumes pending rows.
    function pageHidden(){leaving=true;}
    function pageShown(){leaving=false;void refresh();}
    function visibilityChanged() {
      if (document.visibilityState === "visible") {
        void refresh();
      } else if (!leaving && navigator.onLine && getStoredSession()) {
        // Best effort before mobile browsers suspend the page. Pending rows remain on disk.
        void refreshCloudProgress(true).catch(() => undefined);
      }
    }

    async function refresh(event?: Event) {
      if (!available()) return;
      const userId = getStoredSession()?.user.id;
      const now = Date.now();
      if (!userId || (userId === lastUserId && event?.type !== "online"
        && (refreshing || now - lastRefreshAt < MIN_REFRESH_GAP_MS))) return;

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
    window.addEventListener(LOCAL_PROGRESS_SAVED_EVENT, scheduleSave);
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", pageShown);
    window.addEventListener("pagehide",pageHidden);
    window.addEventListener("online", refresh);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(saveTimer);
      window.removeEventListener(LOCAL_PROGRESS_SAVED_EVENT, scheduleSave);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", pageShown);
      window.removeEventListener("pagehide",pageHidden);
      window.removeEventListener("online", refresh);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    };
  }, []);

  return null;
}
