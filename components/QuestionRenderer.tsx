"use client";

import { Strikethrough } from "lucide-react";
import { memo } from "react";
import type { AssessmentQuestion, UserAnswer } from "@/lib/types";
import { stableOptionId, optionKey, optionLabel, toggleStatement } from "@/lib/score";

type Props = {
  question: AssessmentQuestion;
  answer?: UserAnswer;
  revealed?: boolean;
  excluded?: string[];
  highlighted?: string[];
  onExclude?: (id: string) => void;
  onChange: (answer: UserAnswer) => void;
};

export const QuestionRenderer = memo(function QuestionRenderer(props: Props) {
  return props.question.type === "KPRIM" ? <KPrimQuestion {...props}/> : <TypeAQuestion {...props}/>;
});

function TypeAQuestion({ question, highlighted, answer, revealed, onChange, excluded, onExclude }: Props) {
  return (
    <div className="grid gap-3">
      {question.options.map((option) => {
        const key = optionKey(option);
        const flagged = highlighted?.includes(stableOptionId(option)) || undefined;
        const selected = answer?.selected === key;
        const state = revealed
          ? option.correct ? "is-correct" : selected ? "is-wrong" : ""
          : selected ? "is-selected" : "";

        const strike = !!excluded?.includes(stableOptionId(option));
        return (
          <div className="learn-choice" key={key}>
          <button
            type="button"
            aria-pressed={selected}
            className={`question-option grid grid-cols-[34px_1fr] items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 text-left ${state}`}
            disabled={revealed}
            data-reported={flagged}
            data-reported-option={flagged ? stableOptionId(option) : undefined}
            data-excluded={!revealed && strike}
            onClick={() => onChange(selected ? {} : { selected: key })}
          >
            <strong className="grid h-8 w-8 place-items-center rounded-full bg-black/5 dark:bg-white/10">{optionLabel(option)}</strong>
            <span className="question-option-copy">
              <span>{option.text}{flagged && <small> · Gemeldet</small>}</span>
              {revealed && (option.correct || selected) && (
                <small>{option.correct ? selected ? "Deine Antwort ist richtig" : "Richtige Antwort" : "Deine Antwort"}</small>
              )}
            </span>
          </button>
          {onExclude && !revealed && (
            <button type="button" className="learn-strike" aria-pressed={strike}
              aria-label={`Antwort ${optionLabel(option)} durchstreichen`} title="Durchstreichen"
              onClick={() => onExclude(stableOptionId(option))}>
              <Strikethrough size={17} aria-hidden />
            </button>
          )}
          </div>
        );
      })}
    </div>
  );
}

function KPrimQuestion({ question, highlighted, answer, revealed, onChange }: Props) {
  const values = answer?.kprim || {};

  return (
    <div className="grid gap-3">
      {question.options.map((option) => {
        const key = optionKey(option);
        const flagged = highlighted?.includes(stableOptionId(option)) || undefined;
        const chosen = values[key];
        const correct = chosen === option.correct;
        const state = revealed
          ? correct ? "is-correct" : "is-wrong"
          : "";

        return (
          <div
            className={`kprim-option grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 md:grid-cols-[34px_1fr_auto] md:items-center ${state}`}
            key={key}
            data-reported={flagged}
            data-reported-option={flagged ? stableOptionId(option) : undefined}
          >
            <strong className="grid h-8 w-8 place-items-center rounded-full bg-black/5 dark:bg-white/10">{optionLabel(option)}</strong>
            <span>{option.text}{flagged && <small> · Gemeldet</small>}
              {revealed && <small className="block mt-1">
                {chosen === undefined ? "Offen" : chosen ? "Du hast «richtig» gewählt" : "Du hast «falsch» gewählt"}
                {" · "}{option.correct ? "Aussage richtig" : "Aussage falsch"}
              </small>}
            </span>
            <div aria-label={"Aussage "+optionLabel(option)} className="kprim-toggle-group flex gap-2" role="group">
              {[true, false].map((value) => (
                <button
                  type="button"
                  aria-pressed={values[key] === value}
                  className={values[key] === value ? "btn-primary" : "btn-secondary"}
                  disabled={revealed}
                  key={String(value)}
                  onClick={() => onChange(toggleStatement(answer, key, value))}
                >
                  {value ? "richtig" : "falsch"}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
