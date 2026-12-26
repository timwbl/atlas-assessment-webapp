"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { loadAssessmentSummaries } from "@/lib/assessmentClient";
import { validateAssessment } from "@/lib/assessmentValidator";
import { sameContent, versionHeaders } from "@/lib/roundContent";
import { examTerms } from "@/lib/examSemester";
import { catalogInsights } from "@/lib/examInsights";
import { findSavedRound, waitForInitialProgress } from "@/lib/progressSync";
import { currentPlan } from "@/lib/plusClient";
import {
  matchesScope,
  practiceDepth,
  practiceHref,
  practiceScope,
  practiceSelection,
  practiceTitle,
  type PracticeScope,
} from "@/lib/practicePool";
import { getProgressSnapshot, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
import { AUTH_SESSION_CHANGED_EVENT, ensureSession, getStoredSession } from "@/lib/supabaseClient";
import { legacySemesterId, STUDY_PROGRAM_CONFIG } from "@/lib/studyProgram";
import type { Assessment, AssessmentProgress, AssessmentSummary, QuickTrainingType, QuizMode } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { ReadinessSummary } from "./BlockReadinessCard";
import { ReadinessGuide } from "./ExamProgress";
import { QuizEngine } from "./QuizEngine";
import { PracticeOptions } from "./PracticeOptions";
import { AtlasPageLoading } from "./AtlasPageLoading";
import styles from "./Practice.module.css";

type Props = {
  unsureOnly?: boolean;
  scope: PracticeScope;
  quick: QuickTrainingType;
  mode: QuizMode;
  limit: number;
  resume: boolean;
};
type Loaded = {
  catalogs: AssessmentSummary[];
  round?: Assessment;
  quick: QuickTrainingType;
  size: number;
  resume: boolean;
};

function FinalReadiness({ catalogs, title }: { catalogs: AssessmentSummary[]; title: string }) {
  const [progress, setProgress] = useState(getProgressSnapshot);
  useEffect(() => {
    const update = () => setProgress(getProgressSnapshot());
    window.addEventListener(PROGRESS_CHANGED_EVENT, update);
    return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, update);
  }, []);
  const data = useMemo(() => catalogInsights(catalogs, progress), [catalogs, progress]);
  return (
    <div className={styles.panel}>
      <ReadinessSummary data={data} title={title} />
      <ReadinessGuide data={data} />
    </div>
  );
}

export function FastQuizClient({ scope: { id }, quick, mode, limit, resume, unsureOnly = false }: Props) {
  const scope = useMemo(() => practiceScope(id)!, [id]);
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<Record<string, AssessmentProgress>>({});
  const [generation, setGeneration] = useState(0);
  const [retry, setRetry] = useState(0);
  const [again, setAgain] = useState<{ kind: QuickTrainingType; size: number }>();
  const heading = practiceTitle(scope);
  const term = examTerms.find((t) => t.year === scope.year && t.exams.includes(scope.exam));
  const examHref = `/progress/exams?term=${term?.id}&exam=${scope.exam}`;
  const base = practiceHref(scope.id);

  useEffect(() => {
    const abort = new AbortController();
    const owner = getStoredSession()?.user.id;
    const changed = () => {
      if (getStoredSession()?.user.id !== owner) {
        abort.abort();
        setLoaded(undefined);
        setAgain(undefined);
        setGeneration((n) => n + 1);
      }
    };
    const update = () => setProgress(getProgressSnapshot());
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, changed);
    setError("");
    setLoaded(undefined);
    async function prepare() {
      if (currentPlan().mode === "free") throw new Error("Für das Kurztraining brauchst du ATLAS+.");
      const [list,saved] = await Promise.all([
        loadAssessmentSummaries(term && legacySemesterId(term.semester,term.year) || ""),
        resume && !again ? findSavedRound(scope.id) :
          quick && !again ? waitForInitialProgress().then(()=>undefined) : undefined,
      ]);
      if (abort.signal.aborted) return;
      const catalogs = list.flatMap(({ assessment: a }) => (a && matchesScope(a, scope) ? [a] : []));
      if (resume && !again && !saved)
        throw new Error(
          "Keine offene Runde gefunden. Prüfe den Stand auf deinem anderen Gerät oder wähle eine neue Runde.",
        );
      if (abort.signal.aborted) return;
      const all = getProgressSnapshot();
      if (!catalogs.length) throw new Error("Für diesen Bereich sind noch keine Übungsfragen verfügbar.");
      const personal = quick === "wrong" || quick === "marked" || unsureOnly;
      const size = personal
        ? Math.min(10, limit || 10)
        : practiceDepth(
            again?.size ||
              saved?.randomLimit ||
              (saved?.fastQuizMode === "readiness" ? 35 : saved?.fastQuizMode === "pulse" ? 15 : limit),
          ).size;
      const kind = again?.kind || saved?.quickType || quick || "adaptive";
      const ready = { catalogs, quick: kind, size, resume: !!saved };
      if (!saved && !again && (!quick || resume)) {
        window.addEventListener(PROGRESS_CHANGED_EVENT, update);
        update();
        setLoaded(ready);
        return;
      }
      const ids =
        saved?.questionOrder || practiceSelection(scope, catalogs, all, kind, size, Date.now(), unsureOnly);
      if (!ids.length) throw new Error("Für diese Auswahl gibt es aktuell keine weiteren Fragen.");
      const session = currentPlan().mode === "plus" ? await ensureSession() : getStoredSession();
      if (abort.signal.aborted) return;
      const response = await fetch(`/api/assessments/${encodeURIComponent(scope.id)}`, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)]),
        headers: {
          "Content-Type": "application/json",
          ...versionHeaders(saved),
          ...(session ? { Authorization: "Bearer " + session.access_token } : {}),
        },
        body: JSON.stringify(ids),
      });
      if (response.status === 401) throw new Error("Bitte melde dich erneut an.");
      if (response.status === 402 || response.status === 403)
        throw new Error("Dein aktueller Zugang umfasst diese Runde nicht.");
      if (response.status === 404) throw new Error("Die ausgewählte Runde ist nicht mehr verfügbar.");
      if (response.status === 409) throw new Error("Eine Frage ist nicht mehr verfügbar. Wähle eine neue Runde.");
      if (!response.ok) throw new Error("Die Fragen konnten nicht geladen werden. Bitte versuche es erneut.");
      const parsed = validateAssessment((await response.json()).assessment);
      if (
        !parsed.ok ||
        parsed.value.id !== scope.id ||
        ids.length !== parsed.value.questions.length ||
        parsed.value.questions.some((q, i) => q.id !== ids[i] || !q.sourceQuestionId || !q.sourceAssessmentId)
      )
        throw new Error("Die Runde ist unvollständig. Dein bisheriger Stand bleibt erhalten.");
      if (saved && !sameContent(parsed.value, saved))
        throw new Error("Die frühere Fassung ist nicht verfügbar. Dein bisheriger Stand bleibt erhalten.");
      if (!abort.signal.aborted && owner === getStoredSession()?.user.id)
        setLoaded({ ...ready, round: parsed.value });
    }
    void prepare().catch((e) => {
      if (!abort.signal.aborted)
        setError(e instanceof Error ? e.message : "Der Katalog konnte nicht geladen werden.");
    });
    return () => {
      abort.abort();
      window.removeEventListener(PROGRESS_CHANGED_EVENT, update);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, changed);
    };
  }, [scope, term, quick, limit, resume, again, generation, retry, unsureOnly]);

  const data = useMemo(
    () => (loaded && !loaded.round ? catalogInsights(loaded.catalogs, progress) : null),
    [loaded, progress],
  );
  if (error)
    return (
      <main id="top" className="shell atlas-subpage-shell">
        <section className={styles.panel} role="alert">
          <h1>{heading}</h1>
          <p>{error}</p>
          <div className={styles.links}>
            <Link prefetch={false} className="learn-link" href={quick || resume ? base : "/assessments"}>
              Zurück
            </Link>
            <button className="btn-secondary" type="button" onClick={() => setRetry((n) => n + 1)}>
              Erneut versuchen
            </button>
          </div>
        </section>
      </main>
    );
  if (loaded?.round)
    return (
      <QuizEngine
        assessment={loaded.round}
        initialMode={mode}
        limit={loaded.size}
        resume={loaded.resume}
        restarted={!!again}
        quick={loaded.quick}
        onNewPractice={() => setAgain({ kind: loaded.quick, size: loaded.size })}
        practiceSummary={
          <FinalReadiness catalogs={loaded.catalogs} title={`${heading} · Readiness der Übungsfragen`} />
        }
      />
    );
  if (!loaded || !data)
    return <AtlasPageLoading title="Kurztraining vorbereiten" />;

  return (
    <main className={`shell atlas-subpage-shell ${styles.page}`}>
      <div className={styles.links}>
        <Link prefetch={false} className="learn-link" href="/assessments">
          <AtlasIcon name="chevronLeft" size={16} />
          Übungen
        </Link>
        <Link prefetch={false} href={examHref} className="learn-link">
          Prüfungsübersicht · {scope.exam}
          <AtlasIcon name="chevronRight" size={16} />
        </Link>
      </div>
      <header>
        <div className="eyebrow">
          {STUDY_PROGRAM_CONFIG[scope.year].label} · {scope.block ? scope.exam : "Alle Blöcke"}
        </div>
        <h1>{heading} · Kurztraining</h1>
      </header>
      <section className={styles.panel}>
        <ReadinessSummary entryKey={scope.id} data={data} title="Readiness der Übungsfragen" />
        <ReadinessGuide data={data} />
      </section>
      <section className={styles.panel}>
        <PracticeOptions
          id={scope.id}
          title={heading}
          catalogs={loaded.catalogs}
          progress={progress}
          limit={limit}
        />
      </section>
    </main>
  );
}
