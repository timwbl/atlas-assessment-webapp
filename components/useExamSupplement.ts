"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  accessGeneration,
  examFamily,
  readinessCatalogs,
  readinessSupplement,
  subscribeToAccess,
  type Supplement,
} from "@/lib/readinessCatalog";
import { StudyLoadError } from "@/lib/assessmentClient";
import type { ExamTerm } from "@/lib/examSemester";

import type { useLearningSources } from "./mobile/useMobileLearningData";

type Response = { key: string; value?: Supplement; failed?: boolean; refused?: boolean };

export function useExamSupplement(term: ExamTerm | undefined, learning: ReturnType<typeof useLearningSources>) {
  const { owner, allAssessments } = learning;
  const revision = useSyncExternalStore(subscribeToAccess, accessGeneration, () => 0);
  const family = term && examFamily(term);
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<Response>();
  const key = JSON.stringify([owner, family, revision, request]);
  useEffect(() => {
    setResult((previous) => (previous?.key === key ? previous : undefined));
    if (!owner || !family) return;
    let active = true;
    void readinessSupplement(family)
      .then((value) => {
        if (active) setResult({ key, value });
      })
      .catch((cause) => {
        const refused = cause instanceof StudyLoadError && [401, 402, 403].includes(cause.status);
        if (active) setResult({ key, failed: true, refused });
      });
    return () => {
      active = false;
    };
  }, [owner, family, key]);
  const current = result?.key === key ? result : undefined;
  const supplement = family ? current?.value : empty;
  const failure =
    learning.error ||
    (learning.stale
      ? "Die Übungen sind nicht auf dem neuesten Stand."
      : learning.ekpFailed
        ? "Selbsttestfragen konnten nicht aktualisiert werden."
        : current?.failed
          ? "Altfragen konnten nicht aktualisiert werden."
          : "");
  const pending = learning.loading || learning.catalogsPending || !supplement || !!failure;
  const catalogs = useMemo(
    () => (pending ? [] : readinessCatalogs(allAssessments, supplement ?? null)),
    [pending, allAssessments, supplement],
  );
  return {
    catalogs,
    pending,
    failure,
    access: current?.refused || !family ? false : current?.value?.access,
    retry: () => {
      learning.retry();
      if (current?.failed) setRequest((n) => n + 1);
    },
  };
}

const empty: Supplement = { access: false, extra: [] };
