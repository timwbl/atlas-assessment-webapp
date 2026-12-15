import { confidenceLabels } from "@/lib/training";
import { useState } from "react";
import { stableOptionId } from "@/lib/score";
import type { Assessment, AssessmentQuestion, QuestionHistory, QuestionVisit } from "@/lib/types";

const labels = { correct: "Richtig", partial: "Teilweise richtig", incorrect: "Falsch" };

export function EkpHistory({ question, visits }: { question: AssessmentQuestion; visits?: QuestionVisit[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!visits?.length) return null;
  const [latest, previous] = visits;
  const change = previous && ((latest.correctStatements ?? latest.points)
    - (previous.correctStatements ?? previous.points));
  const trend = change === undefined ? "Erster Versuch" : change > 0 ? "Verbessert"
    : change < 0 ? "Verschlechtert" : "Gleiche Leistung";
  return (
    <details className="mt-3 rounded-2xl border border-current/10 p-4 text-sm" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-bold">Antwortverlauf · {trend}</summary>
      <ol className="mt-3 grid gap-3">
        {expanded && visits.map((item) => (
          <li key={item.attemptId}>
            <div className="font-semibold">
              <time dateTime={item.completedAt}>{new Date(item.completedAt).toLocaleString("de-CH", {
                dateStyle: "short", timeStyle: "short"
              })}</time> · {labels[item.status]}{item.confidence && ` · ${confidenceLabels[item.confidence]}`}
              {item.correctStatements !== undefined && ` · ${item.correctStatements}/${question.options.length} Aussagen`}
            </div>
            {question.type === "A"
              ? <p>{question.options.find((option) => stableOptionId(option) === item.answer.selected)?.text
                  ?? "Frühere Option nicht mehr verfügbar"}</p>
              : question.options.map((option) => {
                const id = stableOptionId(option);
                const selected = item.answer.kprim?.[id];
                return <p key={id}>{option.text} · {selected === undefined ? "Offen" : selected ? "Richtig" : "Falsch"}
                  {selected !== undefined && (selected === option.correct ? " ✓" : " ✗")}</p>;
              })}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function EkpHistoryList({ assessment, history }: { assessment: Assessment; history: QuestionHistory }) {
  const [expanded, setExpanded] = useState(false);
  const answered = assessment.questions.filter(({ id }) => history[id]?.length)
    .sort((a, b) => history[b.id][0].completedAt.localeCompare(history[a.id][0].completedAt));
  if (!answered.length) return null;
  return (
    <details className="card mt-5 p-5" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-bold">Meine Antworten · {answered.length} Fragen</summary>
      <p className="mt-2 text-sm text-[var(--muted)]">Bis zu zehn Antworten je Frage aus abgeschlossenen Runden, zuletzt beantwortete zuerst.</p>
      {expanded && answered.map((question) => (
        <article key={question.id} className="mt-5">
          <h3 className="font-semibold">{question.stem}</h3>
          <EkpHistory question={question} visits={history[question.id]} />
        </article>
      ))}
    </details>
  );
}
