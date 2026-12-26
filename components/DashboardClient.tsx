"use client";

import { useSyncExternalStore } from "react";
import { DashboardHeader } from "./DashboardHeader";
import { ProgressFocus } from "./ExamProgress";
import { DashboardShortcuts } from "./DashboardShortcuts";
import { NextRound, useStudyActions } from "./LearningActions";
import { useMobileLearningData } from "./mobile/useMobileLearningData";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { practiceCatalogId } from "@/lib/studyProgram";
import { getStoredSession } from "@/lib/supabaseClient";
import styles from "./Dashboard.module.css";

const query = "(max-width: 760px)";
function listen(change: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
export function DashboardClient() {
  const { settings, profile, hydrated, isAdmin } = useUserStudyContext();
  const semester = practiceCatalogId(settings.semester, settings.studyYear);
  const data = useMobileLearningData({
    semester,
    includeBase: !!semester || (hydrated && isAdmin && !settings.studyYear),
    includeEkp: settings.studyYear === "year4",
  });
  const actions = useStudyActions(data);
  const mobile = useSyncExternalStore(
    listen,
    () => matchMedia(query).matches,
    () => false,
  );
  const local = getStoredSession()?.user.user_metadata?.name;
  const name = (profile?.display_name || (typeof local === "string" ? local : "")).trim().split(/\s+/)[0];
  return (
    <main className={"shell " + styles.page} id="top">
      <DashboardHeader mobile={mobile} ready={!data.loading && !data.error} name={name} />
      <div className={styles.overview}>
        <NextRound actions={actions} data={data} />
        <DashboardShortcuts key={data.owner} data={data} actions={actions} />
      </div>
      <ProgressFocus
        learning={data}
        home
        wrongCount={data.wrongCount}
        markedCount={data.markedCount}
        active={actions.rounds.length}
      />
    </main>
  );
}
