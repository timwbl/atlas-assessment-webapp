"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLearningSources } from "./mobile/useMobileLearningData";
import { getProgressSnapshot, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
import { accessGeneration, readinessSupplement, subscribeToAccess } from "@/lib/readinessCatalog";
import { isThreeDContent } from "@/lib/studyProgram";
import { ekpCatalog, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { managedCatalog } from "@/lib/managedAltfragen";
import { isYearOneCatalog, mc1Catalog } from "@/lib/mc1Altfragen";
import { isMixedRound } from "@/lib/practicePool";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";

type Family = NonNullable<Parameters<typeof readinessSupplement>[0]>;
type PrivateRows = { key: string; rows: AssessmentSummary[]; failed: boolean };

function subscribe(update: () => void) {
  window.addEventListener(PROGRESS_CHANGED_EVENT, update);
  return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, update);
}
const empty: Record<string, AssessmentProgress> = {};

// The journal only needs question IDs with an error (open or archived).
// A later cloud merge can introduce a family not present on this device.
export function useLearningCatalog() {
  const progress = useSyncExternalStore(subscribe, getProgressSnapshot, () => empty);
  const revision = useSyncExternalStore(subscribeToAccess, accessGeneration, () => 0);
  const { includeBase, includeEkp, filter } = useMemo(() => {
    let includeBase = false,
      includeEkp = false;
    const families = new Set<Family>();
    for (const { assessmentId: id, questionStats } of Object.values(progress)) {
      if (!id || isMixedRound(id) || !Object.values(questionStats || {}).some((q) => q.wrong > 0)) continue;
      const slot = managedCatalog(id);
      if (isEkpSelfTest(id)) includeEkp = true;
      else if (ekpCatalog(id)) families.add("ekp");
      else if (mc1Catalog(id)) families.add("mc1");
      else if (slot) families.add(slot.family);
      else if (isYearOneCatalog(id)) families.add("year1");
      else includeBase = true;
    }
    return { includeBase, includeEkp, filter: [...families].sort().join(",") };
  }, [progress]);
  const learning = useLearningSources({ includeBase, includeEkp });
  const { owner, ekpFailed } = learning;
  const key = JSON.stringify([owner, revision, filter]);
  const [result, setResult] = useState<PrivateRows>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!filter || !owner) {
      setResult(undefined);
      return;
    }
    let active = true;
    const reads = filter.split(",").map((family) => readinessSupplement(family as Family));
    void Promise.allSettled(reads).then((replies) => {
      if (!active) return;
      setResult({
        key,
        rows: replies.flatMap((r) => (r.status === "fulfilled" ? r.value.extra : [])),
        failed: replies.some((r) => r.status === "rejected"),
      });
    });
    return () => {
      active = false;
    };
  }, [filter, key, owner, retry]);
  const extra = result?.key === key ? result : undefined;
  const catalogs = useMemo(
    () =>
      [...learning.allAssessments, ...(extra?.rows || [])].filter(
        (a) => a.active !== false && !isThreeDContent(a),
      ),
    [learning.allAssessments, extra],
  );
  const error = learning.error || (extra?.failed ? "Geschützte Kataloge konnten nicht geladen werden." : "");
  const loading = learning.loading || (!!filter && !!owner && !extra);
  return {
    catalogs,
    progress,
    loading,
    owner,
    error,
    ekpFailed,
    retry: () => {
      learning.retry();
      if (extra?.failed) {
        setResult(undefined);
        setRetry((n) => n + 1);
      }
    },
  };
}
