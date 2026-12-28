"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { canRestore } from "@/lib/roundStart";
import { reportTarget, roundVersions } from "@/lib/roundContent";
import { ReportQuestion } from "./QuestionReports";
import { QuizKeyboard, SyncIndicator, type SyncState } from "./QuizControls";
import { QuestionImages } from "./QuestionImages";
import { QuestionRenderer } from "./QuestionRenderer";
import { QuestionExplanationPanel } from "./QuestionExplanationPanel";
import { useRoundReadiness } from "./useRoundReadiness";
import { ResultsPage } from "./ResultsPage";
import { AtlasIcon } from "./AtlasIcon";
import { SummaryLinkButton } from "./SummaryLinkPanel";
import { AtlasDialog } from "./ui/AtlasDialog";
import { feedback as ariFeedback } from "./companion/feedback";
import type { Reaction } from "./companion/companion.types";
import { useCompanion } from "./companion/CompanionProvider";
import { getStoredSession } from "@/lib/supabaseClient";
import { studyEvent, type Action } from "@/lib/activity/tracker";
import { restoredKey, roundMetadata } from "@/lib/activity/round";
import { isMixedRound, practiceHref, practiceScope } from "@/lib/practicePool";
import { isEkpExercise, isEkpPractice } from "@/lib/ekpAltfragen";
import { examSelection } from "@/lib/altfragenCatalog";
import { isAltfragenAssessment } from "@/lib/altfragenAccess";
import { analyzeAssessmentResults } from "@/lib/assessmentAnalysis";
import {
  buildResultRows,
  correctAnswerLabel,
  evaluateQuestion,
  isAnswered,
  optionKey,
  questionState,
  reviewState,
  updateAnswer,
  scorePercent,
  stableOptionId,
  stableAnswer,
  toStoredQuestionResult
} from "@/lib/score";
import { createSessionQuestions, fisherYatesShuffle, restoreSessionQuestions } from "@/lib/sessionQuestions";
import { chooseRound, confidenceLabels } from "@/lib/training";
import { syncAssessmentProgress } from "@/lib/cloudProgress";
import {
  recordAttempt,
  pendingProgressIds,
  PROGRESS_CONFIRMED_EVENT,
  reviewQuestionIds,
  saveActiveQuizSession,
  setQuestionPriority,
  toggleQuestionReview,
  getProgressSnapshot,
  getProgress
} from "@/lib/progressStore";
import type {
  ActiveQuizSession,
  Assessment,
  AssessmentQuestion,
  QuestionConfidence,
  QuickTrainingType,
  QuizAttempt,
  QuizMode,
  QuizResultRow,
  UserAnswer
} from "@/lib/types";

type Props = {
  assessment: Assessment;
  initialMode: QuizMode;
  preview?: boolean;
  restarted?: boolean;
  onDailyFinish?: () => void;
  onNewPractice?: () => void;
  practiceSummary?: React.ReactNode;
  resume?: boolean;
  quick?: QuickTrainingType;
  selectedIds?: string[];
  limit?: number;
};

const QUIZ_MODE_LABELS: Record<QuizMode, string> = {
  training: "Training",
  exam: "Prüfung",
  review: "Wiederholung"
};

type Confirmation = ({ kind: "finish" } | { kind: "mode"; mode: QuizMode }) & {
  input: "pointer" | "keyboard";
};
type QuizResult = { rows: QuizResultRow[]; attempt: QuizAttempt; animateArrival: boolean };

type InitialQuizState = {
  mode: QuizMode;
  questions: AssessmentQuestion[];
  index: number;
  answers: Record<string, UserAnswer>;
  revealed: Record<string, boolean>;
  startedAt: string;
  roundId: string;
  restored: boolean;
  draft?:ActiveQuizSession;
};

// Check once, before any timers or session events are mounted. This also covers
// direct links, mixed rounds and starts from the error journal or dashboard.
export function QuizEngine(props: Props) {
  const { assessment, preview, resume, quick, onDailyFinish } = props;
  const [saved] = useState(() => preview || quick === "single"
    ? undefined : getProgressSnapshot(assessment.id.startsWith("psy_") ? "psychology" : "medicine")[assessment.id]?.activeSession);
  const [replacing, setReplacing] = useState(false);
  const stale = saved && resume && !canRestore(assessment, saved);
  if (saved && !replacing && (!resume || stale)) {
    const url = assessment.id.startsWith("psy_") ? "/psychology/quiz/"+assessment.id : practiceHref(assessment.id);
    return <main className="shell page-state-shell">
      <section className="card page-state-card">
        <h1>{stale ? "Die Fragen haben sich geändert" : "Laufende Runde ersetzen?"}</h1>
        <p>{assessment.title} · Frage {saved.currentQuestionIndex + 1} von {saved.questionOrder.length}</p>
        <p>{stale ? "Die gespeicherte Auswahl passt nicht mehr zu den verfügbaren Fragen. " : ""}
          Eine neue Runde ersetzt diesen Zwischenstand. Abgeschlossene Versuche bleiben erhalten.</p>
        <div className="flex flex-wrap gap-3 mt-4">
          {stale ? <button className="btn-primary" type="button" onClick={()=>window.location.reload()}>Erneut laden</button> :
            <Link className="btn-primary" prefetch={false} href={url+"?resume=1"}>Runde fortsetzen</Link>}
          {stale && practiceScope(assessment.id)
            ? <Link prefetch={false} className="btn-secondary" href={url}>Andere Auswahl</Link>
            : <button className="btn-secondary" type="button" onClick={()=>setReplacing(true)}>Neue Runde starten</button>}
          <Link prefetch={false} className="learn-link" href={assessment.id.startsWith("psy_") ? "/psychology/assessment/"+assessment.id : onDailyFinish ? "/train" : practiceScope(assessment.id) ? url : "/assessment/"+encodeURIComponent(assessment.id)}>Zurück</Link>
        </div>
      </section>
    </main>;
  }
  return <QuizSession {...props} resume={resume && !replacing}/>;
}

function QuizSession({
  assessment,
  initialMode,
  onDailyFinish, onNewPractice, practiceSummary, preview=false, restarted=false,
  resume = false,
  selectedIds,
  quick: requestedQuick = "",
  limit: requestedLimit = 0
}: Props) {
  const [owner] = useState(() => getStoredSession()?.user.id);
  const readiness=useRoundReadiness(assessment, owner, preview || assessment.id.startsWith("psy_"));
  const practice = practiceScope(assessment.id);
  const mixed = isMixedRound(assessment.id) || !!onDailyFinish;
  const resumed = useMemo(() => resume ? getProgress(assessment.id).activeSession : undefined,
    [assessment.id, resume]);
  const quick = resumed?.quickType ?? requestedQuick;
  const limit = resumed?.quickType
    ? resumed.randomLimit || resumed.questionOrder.length : requestedLimit;
  const initial = useRef<InitialQuizState | null>(null);
  if (!initial.current) {
    initial.current = createInitialQuizState(assessment, initialMode, resume, quick, limit, selectedIds);
  }
  const inputs = useRef({ assessment, initialMode, resume, quick, limit, selectedIds });
  const consecutiveErrors = useRef(0);
  const pendingSession = useRef<{ assessmentId: string; session: ActiveQuizSession } | null>(null);
  const localSaveTimer = useRef<number | null>(null);
  const cloudSyncTimer = useRef<number | null>(null);
  const reportScene = useCompanion();
  const routePath = usePathname();
  const pendingReaction = useRef<Reaction | undefined>(undefined);
  const [mode, setMode] = useState<QuizMode>(initial.current.mode);
  const [questions, setQuestions] = useState<AssessmentQuestion[]>(initial.current.questions);
  const [index, setIndex] = useState(initial.current.index);
  const [confidence, setConfidence] = useState<Record<string, QuestionConfidence>>(initial.current.draft?.confidenceByQuestion||resumed?.confidenceByQuestion || {});
  const [answers, setAnswers] = useState<Record<string, UserAnswer>>(initial.current.answers);
  const [revealed, setRevealed] = useState<Record<string, boolean>>(initial.current.revealed);
  const [startedAt, setStartedAt] = useState(initial.current.startedAt);
  const [round, setRound] = useState<{ id: string; action: Action }>(() => ({
    id: initial.current!.roundId, action: initial.current!.restored ? "resume" : restarted ? "restart" : "start"
  }));
  const [result, setResult] = useState<QuizResult | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  const [optionsVisited, setOptionsVisited] = useState(false);
  const [excluded, setExcluded] = useState<Record<string, string[]>>(initial.current.draft?.excludedOptions||resumed?.excludedOptions || {});
  const [syncState, setSyncState] = useState<SyncState>("pending");
  const syncVersion = useRef(0);
  const syncSources = useRef<string[]>([]);
  const advancing = useRef(0);
  const submitting = useRef(false);
  const retrySave = useRef<() => void>(() => undefined);
  const sync = useCallback(async (revision: number, sources: string[] = []) => {
    if (revision !== syncVersion.current || owner !== getStoredSession()?.user.id) return;
    if (!owner) { setSyncState("local"); return; }
    syncSources.current = [assessment.id, ...sources];
    setSyncState("syncing");
    const saved = await syncAssessmentProgress(assessment.id, sources).catch(() => false);
    if (revision === syncVersion.current && owner === getStoredSession()?.user.id) {
      const pending = new Set(pendingProgressIds());
      setSyncState(saved && syncSources.current.every(id => !pending.has(id)) ? "synced" : "offline");
    }
  }, [owner, assessment.id]);
  useEffect(() => {
    if (syncState !== "offline") return;
    const check = () => {
      const pending = new Set(pendingProgressIds());
      if (owner === getStoredSession()?.user.id && syncSources.current.every(id => !pending.has(id))) {
        setSyncState("synced");
      }
    };
    window.addEventListener(PROGRESS_CONFIRMED_EVENT, check);
    return () => window.removeEventListener(PROGRESS_CONFIRMED_EVENT, check);
  }, [syncState, owner]);
  const indicator = preview ? <span className="learn-sync">Vorschau</span> : quick === "single" && !result ? <span className="learn-sync">Speichern beim Abschluss</span> : <SyncIndicator status={syncState} retry={() => retrySave.current()} />;
  const [finishError, setFinishError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [progress, setProgress] = useState(() => getProgress(assessment.id));

  useEffect(() => {
    const previous = inputs.current;
    if (previous.assessment === assessment && previous.initialMode === initialMode &&
        previous.resume === resume && previous.quick === quick && previous.limit === limit &&
        (previous.selectedIds === selectedIds || JSON.stringify(previous.selectedIds)===JSON.stringify(selectedIds))) return;
    inputs.current = { assessment, initialMode, resume, quick, limit, selectedIds };

    const next = createInitialQuizState(assessment, initialMode, resume, quick, limit, selectedIds);
    setMode(next.mode);
    setQuestions(next.questions);
    setIndex(next.index);
    setExcluded(next.draft?.excludedOptions||resumed?.excludedOptions || {});
    setConfidence(next.draft?.confidenceByQuestion||resumed?.confidenceByQuestion || {});
    setAnswers(next.answers);
    setRevealed(next.revealed);
    setStartedAt(next.startedAt);
    setRound({ id: next.roundId, action: next.restored ? "resume" : restarted ? "restart" : "start" });
    setProgress(getProgress(assessment.id));
    submitting.current = false;
    advancing.current = 0;
    setResult(null);
    setFinishError("");
  }, [assessment, initialMode, limit, quick, resume, resumed, selectedIds, restarted]);

  useEffect(() => {
    if (assessment.id.startsWith("psy_") || process.env.NEXT_PUBLIC_ATLAS_ACTIVITY !== "1" || preview || !owner || !questions.length ||
        owner !== getStoredSession()?.user.id || window.location.pathname.startsWith("/admin")) return;
    try {
      const action = result ? "finish" : round.action;
      const meta = roundMetadata(assessment,round.id,mode,quick);
      return studyEvent(owner,meta,action);
    } catch { /* Instrumentation is optional even during a storage or network outage. */ }
  }, [assessment, owner, mode, round, result, preview, quick, questions.length]);

  useLayoutEffect(() => {
    consecutiveErrors.current = 0;
    pendingReaction.current = undefined;
  }, [round.id]);

  useLayoutEffect(() => {
    document.body.classList.toggle("is-assessment-active", !result);
    return () => {
      document.body.classList.remove("is-assessment-active");
    };
  }, [result]);

  const questionHeading = useRef<HTMLHeadingElement>(null);
  const focusNextQuestion = useRef(false);
  const questionRail = useRef<HTMLElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const revealPending = useRef(false);
  useLayoutEffect(()=>{
    const element=feedback.current;
    if(!revealPending.current || !element)return;
    revealPending.current=false;
    const rect=element.getBoundingClientRect();
    const height=window.visualViewport?.height || innerHeight;
    if(rect.top>height-160 || rect.top<0)
      window.scrollBy({top:rect.top-Math.round(height*.32),behavior:"instant"});
  },[revealed]);

  useLayoutEffect(() => {
    if (!focusNextQuestion.current) return;
    focusNextQuestion.current = false;
    const heading = questionHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "nearest" });
  }, [index, mode, questions, result]);

  useLayoutEffect(() => {
    const rail = questionRail.current;
    const current = rail?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!rail || !current) return;
    const bounds = rail.getBoundingClientRect();
    const step = current.getBoundingClientRect();
    const margin = Math.min(step.width + 10, Math.max(0, (bounds.width - step.width) / 2));
    if (step.left < bounds.left + margin) rail.scrollLeft += step.left - bounds.left - margin;
    else if (step.right > bounds.right - margin) rail.scrollLeft += step.right - bounds.right + margin;
  }, [index, questions, result]);

  const goToQuestion = useCallback((next: number) => {
    focusNextQuestion.current = true;
    setIndex(next);
  }, []);

  useEffect(() => {
    if (preview) return;
    if (quick === "single") {
      if(result)try { window.history.replaceState({...window.history.state,atlasSingleRound:null},""); } catch { /* Optional history entry. */ }
      return;
    }
    if (result) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("resume") === "1") return;
    url.searchParams.set("resume", "1");
    window.history.replaceState(window.history.state, "", url);
  }, [result, quick, preview, round.id, startedAt, assessment.id, owner, mode]);

  const feedbackTiming = resumed?.feedback ?? assessment.quiz?.feedback;
  const versions = useMemo(() => roundVersions(assessment,questions),[assessment,questions]);
  const sessionOrder = useMemo(() => ({
    ...versions,
    ...(feedbackTiming && {feedback:feedbackTiming}),
    questionOrder: questions.map((item) => item.id),
    optionOrder: Object.fromEntries(questions.map((item) => [item.id, item.options.map(stableOptionId)]))
  }), [questions,versions,feedbackTiming]);
  const sessionAnswers = useMemo(() => stableSessionAnswers(questions, answers), [questions, answers]);

  useEffect(() => {
    if (preview || result || !questions.length) {
      pendingSession.current = null;
      return;
    }
    const session: ActiveQuizSession = {
      roundId: round.id,
      assessmentId: assessment.id,
      blockId: assessment.block,
      lectureId: assessment.lectureCode,
      currentQuestionIndex: index,
      answers: sessionAnswers,
      excludedOptions: excluded,
      confidenceByQuestion: confidence,
      ...sessionOrder,
      revealedQuestionIds: Object.keys(revealed).filter((id) => revealed[id]),
      startedAt,
      lastOpenedAt: new Date().toISOString(),
      mode,
      quickType: quick,
      randomLimit: limit || undefined,
      device: window.matchMedia("(max-width: 760px)").matches ? "mobile" : "desktop"
    };
    if (quick==="single") {
      // A journal exercise may run alongside a saved lecture. Keep its
      // answer IDs on this history entry, never in the lecture's active slot.
      try {
        window.history.replaceState({...window.history.state,atlasSingleRound:{
          id:round.id,startedAt,catalog:assessment.id,owner,mode,path:window.location.href,draft:session
        }},"");
      } catch { /* Only completed journal attempts are saved to the account. */ }
      return;
    }
    pendingSession.current = { assessmentId: assessment.id, session };

    const revision = ++syncVersion.current;
    setSyncState("pending");
    let saved = false;
    const persist = () => {
      if (revision !== syncVersion.current || owner !== getStoredSession()?.user.id) return;
      try {
        // A cloud merge may replace the object holding the same saved answers.
        // Hide/unmount should only flush edits still waiting on the local timer.
        if (pendingSession.current?.session === session) {
          if(saveActiveQuizSession(assessment.id, session).activeSession!==session) {
            setSyncState("conflict");
            return;
          }
          pendingSession.current = null;
        }
        saved = true;
        setSyncState("local");
      } catch { setSyncState("failed"); }
    };
    retrySave.current = () => {
      if (!saved) persist();
      if (saved) void sync(revision);
    };
    if (localSaveTimer.current !== null) window.clearTimeout(localSaveTimer.current);
    localSaveTimer.current = window.setTimeout(() => {
      persist();
      localSaveTimer.current = null;
    }, 180);

    if (cloudSyncTimer.current !== null) window.clearTimeout(cloudSyncTimer.current);
    cloudSyncTimer.current = window.setTimeout(() => {
      if (saved) void sync(revision);
      cloudSyncTimer.current = null;
    }, 2200);
  }, [sessionAnswers, sessionOrder, excluded, confidence, sync, assessment, index, limit, mode, owner, questions, quick, result, revealed, startedAt, preview, round.id]);

  useEffect(() => {
    function flushSession() {
      const pending = pendingSession.current;
      if (pending && owner === getStoredSession()?.user.id) {
        try {
          if (saveActiveQuizSession(pending.assessmentId, pending.session).activeSession===pending.session) {
            pendingSession.current = null;
            setSyncState("local");
          } else setSyncState("conflict");
        } catch { setSyncState("failed"); }
      }
    }

    function saveBeforeBackground() {
      if (document.visibilityState === "hidden") flushSession();
    }
    document.addEventListener("visibilitychange", saveBeforeBackground);
    window.addEventListener("pagehide", flushSession);
    return () => {
      document.removeEventListener("visibilitychange", saveBeforeBackground);
      window.removeEventListener("pagehide", flushSession);
      if (localSaveTimer.current !== null) window.clearTimeout(localSaveTimer.current);
      if (cloudSyncTimer.current !== null) window.clearTimeout(cloudSyncTimer.current);
      flushSession();
    };
  }, [owner]);

  function clearConfidence(id: string) {
    setConfidence(prev => {
      if (!prev[id]) return prev;
      const next = {...prev};
      delete next[id];
      return next;
    });
  }
  const question = questions[index];
  const questionId = question?.id;
  const usesImmediateFeedback = mode !== "exam" && (mode === "review" || feedbackTiming !== "Abgabe");
  const isRevealed = usesImmediateFeedback && !!revealed[questionId];

  // Publish only after the corresponding question/feedback/result is mounted.
  // Revisiting an already revealed question has no pending event.
  useLayoutEffect(() => {
    if (preview) return;
    const state = result ? "result" : mode === "exam" || !questionId ? "blocked" : "training";
    reportScene({ path: routePath, owner, state, at: performance.now(),
      reaction: result ? "wave" : isRevealed && feedback.current ? pendingReaction.current : undefined });
    pendingReaction.current = undefined;
    return () => reportScene(null);
  }, [reportScene, routePath, preview, owner, round.id, mode, questionId, result, isRevealed]);
  const setAnswer = useCallback((answer: UserAnswer) => {
    if (!questionId) return;
    advancing.current = 0;
    clearConfidence(questionId);
    setAnswers((current) => updateAnswer(current, questionId, answer));
    const selected = question.options.find((option) => optionKey(option) === answer.selected);
    if (selected) {
      const id = stableOptionId(selected);
      setExcluded((prev) => prev[questionId]?.includes(id)
        ? { ...prev, [questionId]: prev[questionId].filter((key) => key !== id) } : prev);
    }
  }, [question, questionId]);

  const steps = useMemo(() => questions.map((item) =>
    questionState(item, answers[item.id], mode, !!revealed[item.id])), [answers, mode, questions, revealed]);
  const detailHref = assessment.id.startsWith("psy_") ? "/psychology/assessment/"+assessment.id : practice ? practiceHref(assessment.id) : onDailyFinish ? "/train" : quick === "single" ? "/progress/journal" : mixed ? examSelection(assessment) : isAltfragenAssessment(assessment)
    ? `/assessment/${assessment.id}?origin=altfragen`
    : `/assessment/${assessment.id}`;

  if (result) {
    return (
      <ResultsPage
        daily={!!onDailyFinish}
        practiceSummary={practiceSummary}
        syncIndicator={indicator}
        saveWarning={finishError}
        readiness={finishError ? undefined : readiness.forAttempt(result.attempt.id)}
        history={progress.questionHistory}
        assessment={assessment}
        animateArrival={result.animateArrival}
        rows={result.rows}
        attempt={result.attempt}
        random={quick === "random"}
        onRestart={onNewPractice || (() => restart(quick === "random" && mode === "review" ? "training" : mode))}
        onRepeatUnsure={ids => restartWithQuestions(result.rows.filter(({question})=>ids.has(question.id)).map(row=>row.question),"review")}
        onRepeatWrong={() => restartWithQuestions(result.rows.filter((row) => !row.correct).map((row) => row.question), "review")}
      />
    );
  }

  if (!questions.length || !question) {
    return (
      <main className="shell">
        <div className="card p-6">
          <h1 className="text-2xl font-black">Keine passenden Fragen</h1>
          <p className="mt-2 text-[var(--muted)]">{quick === "unseen" ? "Du hast alle Fragen dieses Katalogs bereits beantwortet." : quick === "weak" ? "Zurzeit gibt es hier keine falschen oder unsicheren Antworten." : "Wähle eine andere Runde oder markiere Fragen zur Wiederholung."}</p>
          <Link prefetch={false} className="btn-primary mt-5 inline-flex items-center" href={detailHref}>Zurück</Link>
        </div>
      </main>
    );
  }

  const currentAnswer = answers[question.id] || {};
  const evaluation = evaluateQuestion(question, currentAnswer);
  const currentCorrect = evaluation.status === "correct";
  const resultLabel = !currentAnswer.selected && !Object.keys(currentAnswer.kprim || {}).length
    ? "Ohne Antwort"
    : steps[index] === "open" ? "Unvollständig"
    : evaluation.status === "correct" ? "Richtig"
      : evaluation.status === "partial" ? "Teilweise richtig" : "Nicht richtig";
  const sourceId = mixed && question.sourceAssessmentId || assessment.id;
  const sourceQuestion = mixed && question.sourceQuestionId || question.id;
  const stat = (mixed ? getProgressSnapshot()[sourceId] : progress)?.questionStats[sourceQuestion];
  const modeLabel = QUIZ_MODE_LABELS[mode];
  const progressPercent = Math.round(((index + 1) / questions.length) * 100);
  const answeredCount = steps.filter((step) => step !== "open").length;
  const openCount = questions.length - answeredCount;

  function requestFinish(animateArrival: boolean) {
    if (openCount) setConfirmation({ kind: "finish", input: animateArrival ? "pointer" : "keyboard" });
    else finishQuiz(animateArrival);
  }

  function requestMode(next: QuizMode, pointer: boolean) {
    if (next === mode) return;
    if (Object.keys(answers).length || Object.values(revealed).some(Boolean)) {
      setConfirmation({ kind: "mode", mode: next, input: pointer ? "pointer" : "keyboard" });
    } else {
      restart(next);
    }
  }

  function revealOrNext(animateArrival: boolean) {
    const now = performance.now();
    if (now < advancing.current || submitting.current) return;
    advancing.current = now + 235;
    if (usesImmediateFeedback && !revealed[question.id]) {
      revealPending.current=true;
      setRevealed((current) => ({ ...current, [question.id]: true }));
      const next = ariFeedback(isAnswered(question, currentAnswer), evaluation.status, mode, consecutiveErrors.current);
      consecutiveErrors.current = next.errors;
      pendingReaction.current = next.reaction;
      return;
    }
    if (index >= questions.length - 1) requestFinish(animateArrival);
    else goToQuestion(index + 1);
  }

  function retryCurrentQuestion() {
    clearConfidence(question.id);
    setAnswers((current) => {
      const next = { ...current };
      delete next[question.id];
      return next;
    });
    setRevealed((current) => ({ ...current, [question.id]: false }));
  }

  function finishQuiz(animateArrival: boolean) {
    if (submitting.current) return;
    if (owner !== getStoredSession()?.user.id) {
      setFinishError("Das Konto wurde gewechselt. Öffne die Übung im ursprünglichen Konto erneut.");
      return;
    }
    submitting.current = true;
    const rows = buildResultRows(questions, answers);
    const correct = rows.filter((row) => row.correct).length;
    const partial = rows.filter((row) => reviewState(row) === "partial").length;
    const incorrect = rows.filter((row) => reviewState(row) === "incorrect").length;
    const points = rows.reduce((sum, row) => sum + row.points, 0);
    const maxPoints = rows.reduce((sum, row) => sum + row.maxPoints, 0);
    const completedAt = new Date().toISOString();
    const analysis = analyzeAssessmentResults(assessment, rows);
    const attempt: QuizAttempt = {
      ...versions,
      id: createAttemptId(),
      assessmentId: assessment.id,
      mode,
      score: scorePercent(rows),
      correct,
      partial,
      incorrect,
      open: rows.length - correct - partial - incorrect,
      points,
      maxPoints,
      total: rows.length,
      startedAt,
      completedAt,
      answers: rows.reduce<Record<string, UserAnswer>>((acc, row) => {
        acc[row.question.id] = stableAnswer(row.question, row.answer);
        return acc;
      }, {}),
      wrongQuestionIds: rows.filter((row) => !row.correct).map((row) => row.question.id),
      questionResults: rows.map(row => ({
        ...toStoredQuestionResult(row),
        ...(row.question.contentVersion && { contentVersion: row.question.contentVersion }),
        ...(row.question.sourceAssessmentId && { sourceAssessmentId: row.question.sourceAssessmentId }),
        ...(row.question.sourceQuestionId && { sourceQuestionId: row.question.sourceQuestionId }),
        confidence: confidence[row.question.id]
      })),
      analysis
    };

    const revision = ++syncVersion.current;
    function saveResult() {
      if (owner !== getStoredSession()?.user.id || revision !== syncVersion.current) return;
      submitting.current = true;
      try {
        if (localSaveTimer.current !== null) window.clearTimeout(localSaveTimer.current);
        if (cloudSyncTimer.current !== null) window.clearTimeout(cloudSyncTimer.current);
        const savedProgress = recordAttempt(assessment, attempt, rows, quick === "single", readiness.capture(attempt));
        pendingSession.current = null;
        setProgress(savedProgress);
        setFinishError("");
      } catch {
        submitting.current = false;
        setSyncState("failed");
        setFinishError("Die Runde konnte nicht gespeichert werden. Bitte prüfe den verfügbaren Speicher und gib erneut ab.");
        return;
      }
      // Never retry a recorded attempt because an independent notification failed.
      setResult({ rows, attempt, animateArrival });
      const sources = mixed ? [...new Set(rows.flatMap(({ question }) =>
        question.sourceAssessmentId && answers[question.id] ? [question.sourceAssessmentId] : []))] : [];
      retrySave.current = () => { void sync(revision, sources); };
      retrySave.current();
      onDailyFinish?.();
    }
    if (preview) setResult({ rows, attempt, animateArrival });
    else {
      retrySave.current = saveResult;
      saveResult();
    }
  }

  function restart(nextMode: QuizMode) {
    focusNextQuestion.current = true;
    const selected = selectQuestions(assessment, nextMode, quick, limit, selectedIds);
    setMode(nextMode);
    setQuestions(createSessionQuestions(selected));
    setIndex(0);
    setExcluded({});
    setConfidence({});
    setAnswers({});
    setRevealed({});
    setStartedAt(new Date().toISOString());
    setRound({ id: createAttemptId(), action: "restart" });
    submitting.current = false;
    advancing.current = 0;
    setResult(null);
    setFinishError("");
    setProgress(getProgress(assessment.id));
    consecutiveErrors.current = 0;
  }

  function restartWithQuestions(nextQuestions: AssessmentQuestion[], nextMode: QuizMode) {
    focusNextQuestion.current = true;
    setMode(nextMode);
    setQuestions(createSessionQuestions(nextQuestions));
    setIndex(0);
    setExcluded({});
    setConfidence({});
    setAnswers({});
    setRevealed({});
    setStartedAt(new Date().toISOString());
    setRound({ id: createAttemptId(), action: "restart" });
    submitting.current = false;
    advancing.current = 0;
    setResult(null);
    setFinishError("");
    consecutiveErrors.current = 0;
  }

  return (
    <main id="top" data-study-quiz={preview?undefined:""} className={`shell quiz-shell atlas-quiz-shell quiz-mode-${mode}`}>
      <section className="atlas-quiz-session" aria-label="Laufende Runde">
        <div className="quiz-session-header">
          <Link prefetch={false} className="atlas-quiz-exit" href={detailHref}>
            Beenden
          </Link>
          <div className="atlas-quiz-session-status">
            <strong aria-hidden="true">Frage {index + 1} von {questions.length}</strong>
            <span>{modeLabel} · {answeredCount} beantwortet</span>
          </div>
          <button
            type="button"
            disabled={preview} aria-label="Frage markieren"
            aria-pressed={!!stat?.markedForReview}
            className={stat?.markedForReview ? "atlas-quiz-review-button is-marked" : "atlas-quiz-review-button"}
            onClick={() => {
              if (preview) return;
              try {
                const saved = toggleQuestionReview(sourceId, sourceQuestion);
                setProgress(mixed ? { ...progress } : saved);
                setFinishError("");
              } catch { setFinishError("Markierung nicht gespeichert. Prüfe den freien Speicherplatz."); }
            }}
          >
            <AtlasIcon name="bookmark" />
            <span>{stat?.markedForReview ? "Markiert" : "Markieren"}</span>
          </button>
        </div>

        <div className="atlas-quiz-progress-row">
          <div
            aria-label="Fortschritt" aria-valuetext={`Frage ${index + 1} von ${questions.length}`}
            aria-valuemax={questions.length}
            aria-valuemin={1}
            aria-valuenow={index + 1}
            className="atlas-quiz-progress-track"
            role="progressbar"
          >
            <div style={{ width: `${progressPercent}%` }} />
          </div>
        </div>

        <nav aria-label="Fragen der Übung" className="quiz-progress-nav atlas-quiz-question-rail" ref={questionRail}>
          {questions.map((item, itemIndex) => (
            <QuestionStep key={item.id} number={itemIndex + 1} current={index === itemIndex}
              state={steps[itemIndex]} onSelect={goToQuestion} />
          ))}
        </nav>
        <div className="learn-tools">
          <button type="button" className="learn-link" aria-label="Fragenübersicht" onClick={() => setGridOpen(true)}>
            <AtlasIcon name="dashboard" size={16} /> Fragen
          </button>
        </div>
        <details
          className="quiz-session-options"
          onToggle={(event) => {
            if (event.currentTarget.open) setOptionsVisited(true);
          }}
          onKeyDown={(event) => {
            const group = event.currentTarget;
            if (event.key !== "Escape" || event.defaultPrevented || !group.open) return;
            if (!(event.target instanceof Element) || !group.contains(event.target)) return;
            event.preventDefault();
            group.open = false;
            group.querySelector("summary")?.focus();
          }}
        >
          <summary className="atlas-disclosure-summary">
            Modus und Optionen
            <AtlasIcon className="atlas-disclosure-chevron" name="chevronDown" size={16} />
          </summary>
          <p className="text-sm text-[var(--muted)]">A–E wählt die Antwort. Bei K-prim wechselt der Buchstabe zwischen richtig, falsch und offen. Enter zeigt die Lösung oder führt weiter.</p>
          <div className="quiz-session-option-content">
            {!onDailyFinish && <div className="quiz-mode-tabs atlas-quiz-mode-tabs" role="group" aria-label="Quizmodus">
              {(["training", "exam", "review"] as QuizMode[]).map((value) => (
                <button
                  aria-pressed={mode === value}
                  className={mode === value ? "is-active" : ""}
                  key={value}
                  onClick={(event) => requestMode(value, event.detail > 0)}
                  type="button"
                >
                  {QUIZ_MODE_LABELS[value]}
                </button>
              ))}
            </div>}
            <div className="quiz-session-option-actions">
              <button
                disabled={preview} aria-pressed={stat?.priority === "high"}
                className="btn-secondary"
                onClick={() => {
                  try {
                    const saved = setQuestionPriority(sourceId, sourceQuestion, stat?.priority === "high" ? "normal" : "high");
                    setProgress(mixed ? { ...progress } : saved);
                    setFinishError("");
                  } catch { setFinishError("Priorität nicht gespeichert. Prüfe den freien Speicherplatz."); }
                }}
                type="button"
              >
                {stat?.priority === "high" ? "Priorität entfernen" : "Frage priorisieren"}
              </button>
              {!assessment.id.startsWith("psy_") && optionsVisited && <SummaryLinkButton assessment={assessment} />}
              <button className="btn-secondary" onClick={(event) => requestFinish(event.detail > 0)} type="button">Jetzt abgeben</button>
            </div>
          </div>
        </details>
        {indicator}
      </section>

      {finishError && <p className="quiz-save-warning" role="alert">{finishError}</p>}
      <article
        className="quiz-question-card atlas-quiz-card"
        data-ekp-chart={isEkpPractice(question.sourceAssessmentId || assessment.id) || undefined}
      >
        <div className="atlas-quiz-card-meta">
          <span>{question.type === "KPRIM" ? "K-prim" : "Typ A"}</span>
          <span>Level {question.difficulty}</span>
        </div>
        <h1 className="quiz-question-title" ref={questionHeading} tabIndex={-1}>{question.stem}</h1>
        <QuestionImages images={!usesImmediateFeedback ? question.images?.map(({src,alt})=>({src,alt})) : question.images} key={question.id} />
        <div className="atlas-quiz-answer-list">
          <QuizKeyboard question={question} answer={currentAnswer} locked={isRevealed} change={setAnswer}
            advance={() => revealOrNext(false)} />
          <QuestionRenderer question={question} answer={currentAnswer} revealed={isRevealed} onChange={setAnswer}
            excluded={excluded[question.id]} onExclude={(id) => {
              const chosen = question.options.find((option) => optionKey(option) === currentAnswer.selected);
              if (chosen && stableOptionId(chosen) === id) setAnswer({});
              setExcluded((current) => {
                const prior = current[question.id] || [];
                return { ...current, [question.id]: prior.includes(id) ? prior.filter((value) => value !== id) : [...prior, id] };
              });
            }} />
        </div>

        {mode === "training" && steps[index] === "answered" && (
          <div className="learn-confidence" role="group" aria-label="Antwortsicherheit">
            <span>Wie sicher bist du? <small>Optional</small></span>
            <div>{(Object.keys(confidenceLabels) as QuestionConfidence[]).map(value =>
              <button key={value} type="button" aria-pressed={confidence[question.id] === value}
                onClick={() => confidence[question.id] === value ? clearConfidence(question.id)
                  : setConfidence(prev => ({...prev, [question.id]:value}))}>{confidenceLabels[value]}</button>)}</div>
          </div>
        )}
        {isRevealed && (
          <div ref={feedback} className={`quiz-feedback ${currentCorrect ? "is-correct" : evaluation.status === "partial" ? "is-partial" : "is-wrong"}`}>
            <div role="status">
              <strong>{resultLabel}</strong>
              <p>Richtige Antwort: {correctAnswerLabel(question)}</p>
            </div>
            <QuestionExplanationPanel
              answer={currentAnswer}
              compact
              objective={assessment.learningObjectives.find((item) => item.id === question.learningObjectiveId)?.text}
              question={question}
            />
          </div>
        )}

        <div className="quiz-action-row">
          <button type="button" className="btn-secondary" disabled={index === 0} onClick={event => { if (event.detail < 2) goToQuestion(index - 1); }}>
            Zurück
          </button>
          <div className="quiz-action-buttons">
            {mode === "review" && isRevealed && (
              <button type="button" className="btn-secondary" onClick={retryCurrentQuestion}>
                Nochmals üben
              </button>
            )}
            <button type="button" className="btn-primary" onClick={(event) => { if (event.detail < 2) revealOrNext(event.detail > 0); }}>
              {usesImmediateFeedback && !revealed[question.id]
                ? "Lösung zeigen"
                : mode === "review" && isRevealed
                  ? "Verstanden"
                  : index >= questions.length - 1
                    ? "Abgeben"
                    : "Weiter"}
            </button>
          </div>
        </div>
        <div className="learn-tools">
          {!preview && <ReportQuestion key={question.id} {...reportTarget(assessment, question, mixed)} />}
        </div>

      </article>
      {gridOpen && <AtlasDialog label="Fragenübersicht" className="learn-dialog" onDismiss={() => setGridOpen(false)}>
        {(dismiss) => <>
          <div className="learn-tools"><h2>Fragenübersicht</h2>
            <button type="button" className="learn-link" onClick={dismiss}>Schliessen</button></div>
          <p className="my-2 text-sm text-[var(--muted)]">{answeredCount} beantwortet · {openCount} offen</p>
          {openCount > 0 && <button type="button" className="btn-secondary" onClick={() => {
            setGridOpen(false);
            goToQuestion(steps.indexOf("open"));
          }}>Zur ersten offenen Frage</button>}
          <nav className="learn-grid" aria-label="Alle Fragen">
            {questions.map((item, i) => <QuestionStep key={item.id} number={i + 1} current={index === i}
              state={steps[i]} marked={!!(mixed && item.sourceAssessmentId && item.sourceQuestionId
                ? getProgressSnapshot()[item.sourceAssessmentId]?.questionStats[item.sourceQuestionId]
                : progress.questionStats[item.id])?.markedForReview}
              onSelect={(next) => { setGridOpen(false); goToQuestion(next); }} />)}
          </nav>
        </>}
      </AtlasDialog>}
      {confirmation && (
        <AtlasDialog
          className="quiz-confirmation"
          label={confirmation.kind === "finish" ? "Übung abgeben?" : "Quizmodus wechseln?"}
          onDismiss={() => setConfirmation(null)}
          openingInput={confirmation.input}
        >
          {(dismiss) => (
            <>
              <h2>{confirmation.kind === "finish" ? "Übung abgeben?" : "Quizmodus wechseln?"}</h2>
              <p>{confirmation.kind === "finish"
                ? openCount === 1 ? "Eine Frage ist noch offen." : `${openCount} Fragen sind noch offen.`
                : `Mit «${QUIZ_MODE_LABELS[confirmation.mode]}» beginnst du eine neue Runde. Die Antworten aus dieser Runde gehen dabei verloren.`}</p>
              <div className="quiz-confirmation-actions">
                {confirmation.kind === "finish" && openCount > 0 && <button className="btn-secondary" type="button"
                  onClick={() => { setConfirmation(null); goToQuestion(steps.indexOf("open")); }}>Erste offene Frage</button>}
                <button className="btn-secondary" onClick={dismiss} type="button">Weiter üben</button>
                <button
                  className="btn-primary"
                  onClick={(event) => {
                    setConfirmation(null);
                    if (confirmation.kind === "finish") finishQuiz(event.detail > 0);
                    else restart(confirmation.mode);
                  }}
                  type="button"
                >
                  {confirmation.kind === "finish" ? "Übung abgeben" : "Modus wechseln"}
                </button>
              </div>
            </>
          )}
        </AtlasDialog>
      )}
    </main>
  );
}

const stepLabels = {
  open: "offen", answered: "beantwortet", correct: "richtig", partial: "teilrichtig", incorrect: "falsch"
};

const QuestionStep = memo(function QuestionStep({ number, current, marked, state, onSelect }: {
  marked?: boolean;
  number: number; current: boolean; state: keyof typeof stepLabels; onSelect: (index: number) => void;
}) {
  const label = `Frage ${number}: ${stepLabels[state]}${marked ? ", markiert" : ""}`;
  const icon = state === "correct" ? "check" : state === "incorrect" ? "x" : state === "partial" ? "minus" : null;
  return (
    <button
      type="button" aria-current={current ? "step" : undefined} aria-label={label} title={label}
      className={`quiz-progress-dot atlas-quiz-step is-${state}${current ? " is-current" : ""}`}
      onClick={() => { if (!current || marked !== undefined) onSelect(number - 1); }}
    >
      {number}
      {marked && <span className="learn-mark" />}
      {icon && <AtlasIcon className="quiz-step-complete" name={icon} size={12} />}
    </button>
  );
});

function createAttemptId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `attempt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function selectQuestions(
  assessment: Assessment,
  mode: QuizMode,
  quick: QuickTrainingType = "",
  limit = 0,
  selectedIds?: string[]
): AssessmentQuestion[] {
  let selected: AssessmentQuestion[];

  // A practice response contains exactly the selected questions, already
  // ranked from the source histories. A second draw would drop long rounds.
  if (practiceScope(assessment.id)) return assessment.questions;
  if (quick === "single") {
    const ids = new Set(selectedIds?.slice(0,20));
    return assessment.questions.filter(item => ids.has(item.id));
  }
  if (quick === "weak" && selectedIds) {
    const ids = new Set(selectedIds);
    return assessment.questions.filter(q => ids.has(q.id)).slice(0, limit || 10);
  }
  if (quick === "unseen" || quick === "weak" || quick === "adaptive") {
    const all = getProgressSnapshot(assessment.id.startsWith("psy_") ? "psychology" : "medicine");
    const mixed = isMixedRound(assessment.id);
    return chooseRound(assessment.questions, q => mixed && q.sourceAssessmentId && q.sourceQuestionId
      ? all[q.sourceAssessmentId]?.questionStats[q.sourceQuestionId]
      : all[assessment.id]?.questionStats[q.id], quick, Math.min(limit || 20, isEkpExercise(assessment.id) ? 35 : 20));
  }
  if (quick === "wrong") {
    const progress = getProgress(assessment.id);
    selected = assessment.questions.filter((question) => {
      const stat = progress.questionStats[question.id];
      return stat?.lastCorrect === false;
    });
  } else if (quick === "marked") {
    const progress = getProgress(assessment.id);
    selected = assessment.questions.filter((question) => progress.questionStats[question.id]?.markedForReview);
  } else if (quick === "random") {
    selected = fisherYatesShuffle(assessment.questions);
  } else if (mode === "review") {
    const ids = new Set(reviewQuestionIds(assessment));
    selected = assessment.questions.filter((question) => ids.has(question.id));
  } else {
    const defaults = !quick ? assessment.quiz : undefined;
    const random = defaults?.order === "zufällig" || (mode === "exam" && defaults?.order !== "Reihenfolge");
    selected = random ? fisherYatesShuffle(assessment.questions) : assessment.questions;
    if (!limit && defaults?.limit) limit = defaults.limit;
  }

  return limit > 0 ? selected.slice(0, limit) : selected;
}

function createInitialQuizState(
  assessment: Assessment,
  mode: QuizMode,
  resume: boolean,
  quick: QuickTrainingType,
  limit: number,
  selectedIds?: string[]
): InitialQuizState {
  let single: { id: string; startedAt: string; draft?:ActiveQuizSession } | undefined;
  if (quick === "single" && typeof window !== "undefined") {
    try {
      const prior = window.history.state?.atlasSingleRound;
      if (prior?.catalog === assessment.id && prior.path === window.location.href &&
          prior.owner === getStoredSession()?.user.id && prior.mode === mode && (!prior.draft || canRestore(assessment,prior.draft))) single = prior;
    } catch {}
  }
  const saved = quick==="single"? single?.draft : resume ? getProgress(assessment.id).activeSession : undefined;
  if (saved) {
    const restoredQuestions = restoreSessionQuestions(assessment.questions, saved.questionOrder, saved.optionOrder || {});
    if (!restoredQuestions.length) return createInitialQuizState(assessment, mode, false, quick, limit, selectedIds);
    return {
      draft:single?.draft,
      mode: saved.mode,
      questions: restoredQuestions,
      index: Math.max(0, restoredQuestions.findIndex(q => q.id === saved.questionOrder[saved.currentQuestionIndex])),
      answers: saved.answers,
      revealed: (saved.revealedQuestionIds || []).reduce<Record<string, boolean>>((acc, id) => {
        acc[id] = true;
        return acc;
      }, {}),
      restored: true,
      roundId: restoredKey(assessment.id,saved.startedAt,saved.roundId),
      startedAt: saved.startedAt
    };
  }

  return {
    mode,
    restored: !!single,
    roundId: single?.id || (assessment.id.startsWith("atlas_day_") ? assessment.id : createAttemptId()),
    questions: createSessionQuestions(selectQuestions(assessment, mode, quick, limit, selectedIds)),
    index: 0,
    answers: {},
    revealed: {},
    startedAt: single?.startedAt || new Date().toISOString()
  };
}

function stableSessionAnswers(
  questions: AssessmentQuestion[],
  answers: Record<string, UserAnswer>
): Record<string, UserAnswer> {
  return questions.reduce<Record<string, UserAnswer>>((acc, question) => {
    if (answers[question.id]) acc[question.id] = stableAnswer(question, answers[question.id]);
    return acc;
  }, {});
}
