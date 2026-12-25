"use client";

import { Strikethrough } from "lucide-react";
import { memo } from "react";
import type { AssessmentQuestion, UserAnswer } from "@/lib/types";
import { stableOptionId, optionKey, optionLabel, toggleStatement } from "@/lib/score";

type Props = {
  highlighted?:string[];
  question: AssessmentQuestion;
  answer?: UserAnswer;
  revealed?: boolean;
  excluded?: string[];
  onExclude?: (id: string) => void;
  onChange: (answer: UserAnswer) => void;
};

export const QuestionRenderer = memo(function QuestionRenderer({ highlighted,question, answer, revealed, onChange, excluded, onExclude }: Props) {
  if (question.type === "KPRIM") {
    return <KPrimQuestion highlighted={highlighted} question={question} answer={answer} revealed={revealed} onChange={onChange} />;
  }

  return <TypeAQuestion highlighted={highlighted} excluded={excluded} onExclude={onExclude} question={question} answer={answer} revealed={revealed} onChange={onChange} />;
});

function TypeAQuestion({ highlighted,question, answer, revealed, onChange, excluded, onExclude }: Props) {
  return (
    <div className="grid gap-3">
      {question.options.map((option) => {
        const key = optionKey(option);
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
            data-reported={highlighted?.includes(stableOptionId(option))||undefined}
            data-reported-option={highlighted?.includes(stableOptionId(option))?stableOptionId(option):undefined}
            className={`question-option grid grid-cols-[34px_1fr] items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 text-left ${state}`}
            disabled={revealed}
            data-excluded={!revealed && strike}
            onClick={() => onChange(selected ? {} : { selected: key })}
          >
            <strong className="grid h-8 w-8 place-items-center rounded-full bg-black/5 dark:bg-white/10">{optionLabel(option)}</strong>
            <span className="question-option-copy">
              <span>{option.text}{highlighted?.includes(stableOptionId(option))&&<small> · Gemeldet</small>}</span>
              {revealed && (option.correct || selected) && (
                <small>{option.correct ? "Richtige Antwort" : "Deine Antwort"}</small>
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

function KPrimQuestion({ highlighted,question, answer, revealed, onChange }: Props) {
  const values = answer?.kprim || {};

  return (
    <div className="grid gap-3">
      {question.options.map((option) => {
        const key = optionKey(option);
        const chosen = values[key];
        const correct = chosen === option.correct;
        const state = revealed
          ? correct ? "is-correct" : "is-wrong"
          : "";

        return (
          <div
            data-reported={highlighted?.includes(stableOptionId(option))||undefined}
            data-reported-option={highlighted?.includes(stableOptionId(option))?stableOptionId(option):undefined}
            className={`kprim-option grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 md:grid-cols-[34px_1fr_auto] md:items-center ${state}`}
            key={key}
          >
            <strong className="grid h-8 w-8 place-items-center rounded-full bg-black/5 dark:bg-white/10">{optionLabel(option)}</strong>
            <span>{option.text}{highlighted?.includes(stableOptionId(option))&&<small> · Gemeldet</small>}</span>
            <div aria-label={option.text} className="kprim-toggle-group flex gap-2" role="group">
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
