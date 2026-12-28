"use client";

import { psychologyLibraryLink } from "@/lib/psychologyCatalog";

import { RoundReadiness } from "./RoundReadiness";
import type { ReadinessImpact } from "@/lib/readinessImpact";
import { reportTarget } from "@/lib/roundContent";
import { ReportQuestion } from "./QuestionReports";
import { AtlasIcon } from "./AtlasIcon";
import { isMixedRound, practiceScope, practiceHref } from "@/lib/practicePool";
import { questionsAction } from "@/lib/assessmentAnalysis";
import { getStoredSession } from "@/lib/supabaseClient";
import { returnToLibrary } from "@/lib/learningLocation";
import { exerciseLibraryHref } from "@/lib/librarySelection";
import { examPool, examSelection } from "@/lib/altfragenCatalog";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { EkpHistory } from "./EkpHistory";
import type { QuestionHistory, QuestionVisit } from "@/lib/types";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AssessmentReviewPrompt } from "./AssessmentReviewPrompt";
import { CompletedAssessmentPdfExport } from "./CompletedAssessmentPdfExport";
import { QuestionImages } from "./QuestionImages";
import { QuestionExplanationPanel } from "./QuestionExplanationPanel";
import motion from "./QuizResultMotion.module.css";
import { formatBlockLabel } from "@/lib/blockLabels";
import { optionKey, optionLabel, reviewState } from "@/lib/score";
import type {
  Assessment,
  AssessmentQuestion,
  QuizAttempt,
  QuizResultRow,
  UserAnswer
} from "@/lib/types";

type Props = {
  readiness?:ReadinessImpact | "loading" | null;
  syncIndicator?: React.ReactNode;
  random: boolean;
  saveWarning?: string;
  history?: QuestionHistory;
  assessment: Assessment;
  animateArrival: boolean;
  rows: QuizResultRow[];
  attempt: QuizAttempt;
  onRepeatWrong: () => void;
  onRepeatUnsure: (ids:ReadonlySet<string>)=>void;
  daily?: boolean;
  practiceSummary?: React.ReactNode;
  onRestart: () => void;
};

const statusNames = { incorrect: "Falsch", partial: "Teilrichtig", open: "Offen", correct: "Richtig" };
type ReviewStatus = keyof typeof statusNames;
type ReviewFilter = ReviewStatus | "all" | "practice" | "unsure" | "topic";
const states = Object.keys(statusNames) as ReviewStatus[];
const pageSize = 20;

export function ResultsPage({ readiness, daily, practiceSummary, saveWarning, syncIndicator, history, random, assessment, animateArrival, rows, attempt, onRepeatWrong, onRepeatUnsure, onRestart }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const entries = useMemo(() => rows.map((row, index) => ({
    row, number: index + 1, status: reviewState(row)
  })), [rows]);
  const counts = useMemo(() => {
    const totals = { incorrect: 0, partial: 0, open: 0, correct: 0 };
    for (const entry of entries) totals[entry.status]++;
    return totals;
  }, [entries]);
  const practiceCount = entries.length - counts.correct;
  const [filter, setFilter] = useState<ReviewFilter>(practiceCount && counts.correct ? "practice" : "all");
  const [page, setPage] = useState(0);
  const unsure=useMemo(()=>new Set((attempt.questionResults||[]).filter(r=>r.confidence==="unsure"||r.confidence==="guess")
    .map(r=>r.questionId)),[attempt]);
  const [topic,setTopic]=useState<{label:string;numbers:number[]}>();
  const filtered = entries.filter(({status,number,row}) => filter === "all"
    || (filter === "practice" ? status !== "correct" :
        filter==="topic" ? topic?.numbers.includes(number) :
        filter==="unsure" ? unsure.has(row.question.id) : filter === status));
  const totalPages = Math.ceil(filtered.length / pageSize);
  const points = attempt.points ?? rows.reduce((sum, row) => sum + row.points, 0);
  const maxPoints = attempt.maxPoints ?? rows.length;
  const analysis = attempt.analysis;
  const altfragen = isAltfragenBlock(assessment.block);
  const pool = examPool(assessment.id);
  const practice = practiceScope(assessment.id);
  const mode = attempt.mode === "exam" ? "Prüfung" : attempt.mode === "review" ? "Wiederholung" : "Training";
  function selectFilter(value: ReviewFilter) {
    setFilter(value);
    setPage(0);
  }
  function showTopic(label:string,numbers:number[]){
    setTopic({label,numbers});
    selectFilter("topic");
    requestAnimationFrame(()=>{
      listRef.current?.focus({preventScroll:true});
      listRef.current?.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  function changePage(next: number) {
    setPage(next);
    listRef.current?.focus({ preventScroll: true });
    listRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  return (
    <main id="top" className="shell assessment-review-shell">
      {saveWarning && <p role="alert" className="quiz-save-warning">{saveWarning}</p>}
      <header className="glass assessment-review-hero rounded-[28px] p-5 md:p-7">
        <div className="result-heading">
          <div>
            <div className="eyebrow">
              <span>{mode} abgeschlossen · {altfragen ? "Altfragen" : formatBlockLabel(assessment.block)}</span>
            </div>
            <h1 className="mt-2 font-black" ref={headingRef} tabIndex={-1}>{assessment.title}</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {attempt.total} {attempt.total === 1 ? "Frage" : "Fragen"} · {formatCompletedAt(attempt.completedAt)}
            </p>
          </div>
          <div className={`result-score${animateArrival ? ` ${motion.summary}` : ""}`}>
            <strong>{attempt.score} %</strong>
            <span>{formatPoints(points)} / {formatPoints(maxPoints)} Punkte</span>
          </div>
        </div>
        <div className="result-breakdown" aria-hidden="true">
          {(["correct", "partial", "incorrect", "open"] as const).map((status) =>
            counts[status] ? <span key={status} data-status={status} style={{ flex: counts[status] }} /> : null)}
        </div>
        <div className="result-counts">
          {(["correct", "partial", "incorrect", "open"] as const).map((status) => (
            <span key={status} data-status={status}><b>{counts[status]}</b> {statusNames[status].toLowerCase()}</span>
          ))}
        </div>
        {readiness!==undefined && <RoundReadiness key={attempt.id} value={readiness}/>}
        {syncIndicator}
        <div className="result-buttons">
          {!daily && practiceCount > 0 && (
            <button className="btn-primary" type="button" onClick={onRepeatWrong}>
              {practiceCount} {practiceCount === 1 ? "Frage" : "Fragen"} wiederholen
            </button>
          )}
          {!daily && unsure.size>0 && <button className={practiceCount?"btn-secondary":"btn-primary"} type="button"
            onClick={()=>onRepeatUnsure(unsure)}>{unsure.size} {unsure.size===1?"unsichere Frage":"unsichere Fragen"} üben</button>}
          {daily ? <Link prefetch={false} className="btn-primary" href="/train">Zum Training</Link> : <button className={practiceCount||unsure.size ? "btn-secondary" : "btn-primary"} type="button" onClick={onRestart}>
            {practice ? "Neue Runde" : random ? "Neue Zufallsrunde" : "Erneut starten"}
          </button>}
          <Link prefetch={false} className="btn-secondary" href={assessment.id.startsWith("psy_") ? psychologyLibraryLink(assessment.psychology) : practice ? practiceHref(assessment.id) : altfragen ? examSelection(assessment) : returnToLibrary(getStoredSession()?.user.id||"",assessment.id,exerciseLibraryHref(assessment))}>
            {practice ? "Zur Readiness" : altfragen ? "Zu den Altfragen" : "Zu den Übungen"}
          </Link>
        </div>
      </header>

      {practiceSummary && <details className="card result-more mt-4">
        <summary className="atlas-disclosure-summary">Details zu den Übungsfragen
          <AtlasIcon className="atlas-disclosure-chevron" name="chevronDown" size={16}/>
        </summary>
        {practiceSummary}
      </details>}
      {analysis && (analysis.weaknesses.length > 0 || analysis.errorPatterns.length > 0) && (
        <details className="card result-more mt-4">
          <summary className="atlas-disclosure-summary">
            <span>Lernhinweise{analysis.weaknesses[0] && ` · ${analysis.weaknesses[0].topic}`}</span>
            <AtlasIcon className="atlas-disclosure-chevron" name="chevronDown" size={16} />
          </summary>
          <div className="result-insights">
            {analysis.weaknesses.map((item) => (
              <div key={item.topic}>
                <strong>{item.topic} · {item.reason}</strong>
                <button type="button" className="learn-link" onClick={()=>showTopic(item.topic,item.relatedQuestions)}
                  aria-label={item.topic+" · "+item.recommendedAction}>{item.recommendedAction}</button>
              </div>
            ))}
            {analysis.errorPatterns.map((pattern) => (
              <div key={pattern.pattern}>
                <strong>{pattern.pattern}</strong>
                <p>{pattern.correctionStrategy}</p>
                <button type="button" className="learn-link" onClick={()=>showTopic(pattern.pattern,pattern.exampleQuestionNumbers)}>
                  {questionsAction(pattern.exampleQuestionNumbers)}</button>
              </div>
            ))}
          </div>
        </details>
      )}

      <section className="mt-6" aria-labelledby="review-questions">
        <div className="result-list-heading">
          <h2 className="text-2xl font-black" id="review-questions" ref={listRef} tabIndex={-1}>{filter==="topic"?topic?.label:"Fragen und Lösungen"}</h2>
          <span role="status">{page * pageSize + 1}–{Math.min(filtered.length, (page + 1) * pageSize)} von {filtered.length}</span>
        </div>
        <div className="result-filters" role="group" aria-label="Fragen nach Ergebnis filtern">
          <button type="button" aria-pressed={filter === "all"} onClick={() => selectFilter("all")}>Alle {entries.length}</button>
          {practiceCount > 0 && counts.correct > 0 && (
            <button type="button" aria-pressed={filter === "practice"} onClick={() => selectFilter("practice")}>
              Zum Üben {practiceCount}
            </button>
          )}
          {unsure.size>0 && <button type="button" aria-pressed={filter==="unsure"} onClick={()=>selectFilter("unsure")}>
            Unsicher oder geraten {unsure.size}</button>}
          {states.filter((status) => counts[status] > 0 && counts[status] < entries.length).map((status) => (
            <button key={status} type="button" aria-pressed={filter === status} onClick={() => selectFilter(status)}>
              {statusNames[status]} {counts[status]}
            </button>
          ))}
        </div>
        <div className="grid gap-3">
          {filtered.slice(page * pageSize, (page + 1) * pageSize).map(({ row, number, status }) => (
            <ReviewQuestion key={row.question.id} row={row} number={number} status={status}
              visits={history?.[row.question.id]} assessment={assessment} />
          ))}
        </div>
        {totalPages > 1 && (
          <nav className="result-pagination" aria-label="Weitere Fragen">
            <button className="btn-secondary" type="button" disabled={!page} onClick={() => changePage(page - 1)}>Zurück</button>
            <span>{page + 1} / {totalPages}</span>
            <button className="btn-secondary" type="button" disabled={page + 1 >= totalPages} onClick={() => changePage(page + 1)}>Weiter</button>
          </nav>
        )}
      </section>
      {!daily && !practice && <div className="mt-6"><CompletedAssessmentPdfExport assessment={assessment} attempt={attempt} /></div>}
      {!assessment.id.startsWith("psy_") && !daily && !pool && !practice && <AssessmentReviewPrompt assessment={assessment} />}
    </main>
  );
}

function ReviewQuestion({ visits, assessment, number, row, status }: {
  assessment: Assessment;
  number: number;
  visits?: QuestionVisit[];
  row: QuizResultRow;
  status: ReviewStatus;
}) {
  const [expanded, setExpanded] = useState(false);
  const question = row.question;
  return (
    <article className={`review-question-card card review-status-${status}`}>
      <h3>
        <button className="result-question" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <span className="result-question-meta">
            <span>Frage {number} · {question.type === "KPRIM" ? "K-prim" : "Typ A"}</span>
            <span className={`review-status-badge is-${status}`}>
              {statusNames[status]}{question.type === "KPRIM" && ` · ${formatPoints(row.points)} P`}
            </span>
          </span>
          <span className="result-stem">{question.stem}</span>
          <AtlasIcon name="chevronDown" size={18} />
        </button>
      </h3>
      {expanded && (
        <>
          <QuestionImages images={question.images} />
          <div className="review-option-list">
            {question.options.map((option) => question.type === "KPRIM"
              ? <KPrimReviewOption answer={row.answer} key={optionKey(option)} option={option} />
              : <TypeAReviewOption answer={row.answer} key={optionKey(option)} option={option} />)}
          </div>
          <div className="px-5"><ReportQuestion {...reportTarget(assessment, question, isMixedRound(assessment.id))} /></div>
          <EkpHistory question={question} visits={visits} />
          <QuestionExplanationPanel answer={row.answer}
            objective={assessment.learningObjectives.find((item) => item.id === question.learningObjectiveId)?.text}
            question={question} />
        </>
      )}
    </article>
  );
}

function TypeAReviewOption({
  option,
  answer
}: {
  option: AssessmentQuestion["options"][number];
  answer: UserAnswer;
}) {
  const selected = answer.selected === optionKey(option);
  const className = option.correct && selected
    ? "review-option is-correct is-selected"
    : selected
      ? "review-option is-wrong is-selected"
      : option.correct
        ? "review-option is-correct-answer"
        : "review-option";

  return (
    <div className={className}>
      <strong>{optionLabel(option)}</strong>
      <span>{option.text}</span>
      <small>
        {selected && option.correct
          ? "Deine Antwort · richtig"
          : selected
            ? "Deine Antwort"
            : option.correct
              ? "Richtige Antwort"
              : ""}
      </small>
    </div>
  );
}

function KPrimReviewOption({
  option,
  answer
}: {
  option: AssessmentQuestion["options"][number];
  answer: UserAnswer;
}) {
  const selected = answer.kprim?.[optionKey(option)];
  const matches = selected === option.correct;

  return (
    <div className={`review-option review-kprim-option ${selected === undefined ? "" : matches ? "is-correct" : "is-wrong"}`}>
      <strong>{optionLabel(option)}</strong>
      <span>{option.text}</span>
      <div className="review-kprim-decisions">
        <small>Du: {typeof selected === "boolean" ? decisionLabel(selected) : "offen"}</small>
        <small>Korrekt: {decisionLabel(option.correct)}</small>
      </div>
    </div>
  );
}

function formatCompletedAt(value: string): string {
  return new Intl.DateTimeFormat("de-CH", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(".", ",");
}

function decisionLabel(value: boolean): string {
  return value ? "richtig" : "falsch";
}
