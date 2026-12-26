"use client";

import { Pending } from "@/components/ui/Pending";
import { useEffect } from "react";
import { optionKey, toggleStatement } from "@/lib/score";
import type { AssessmentQuestion, UserAnswer } from "@/lib/types";

type KeyboardProps = {
  question: AssessmentQuestion;
  answer?: UserAnswer;
  locked?: boolean;
  change: (answer: UserAnswer) => void;
  advance: () => void;
};

export function QuizKeyboard({ question, answer, locked, change, advance }: KeyboardProps) {
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.altKey
        || event.metaKey || document.querySelector('dialog[open],[role="dialog"][aria-modal="true"],[role="alertdialog"]')) return;
      const target = event.target;
      if (target instanceof Element && target.closest('.ari-companion,input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]')) return;
      if (event.key === "Enter") {
        if (target instanceof Element && target.closest("button,a,summary,[role=button]")) return;
        event.preventDefault();
        advance();
        return;
      }
      if (locked || !/^[a-z]$/i.test(event.key)) return;
      const option = question.options[event.key.toUpperCase().charCodeAt(0) - 65];
      if (!option) return;
      event.preventDefault();
      const key = optionKey(option);
      if (question.type === "A") change(answer?.selected === key ? {} : { selected: key });
      else {
        const value = answer?.kprim?.[key];
        change(toggleStatement(answer, key, value === undefined));
      }
      // Enter after a letter advances, even if a different button previously had focus.
      document.querySelector<HTMLElement>(".quiz-question-title, .fast-quiz-question h1")?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [question, answer, locked, change, advance]);
  return null;
}

export type SyncState = "pending" | "local" | "syncing" | "synced" | "offline" | "failed" | "conflict";
const labels = {
  pending: "Speichern", local: "Lokal gespeichert", syncing: "Abgleich läuft",
  synced: "Synchronisiert", offline: "Lokal gespeichert · Abgleich ausstehend", failed: "Speichern fehlgeschlagen",
  conflict: "Ein neuerer Stand liegt vor. Diese Änderung wurde nicht gespeichert."
};
export function SyncIndicator({ status, retry }: { status: SyncState; retry: () => void }) {
  return <span className="learn-sync" data-state={status}>
    {status==="pending" || status==="syncing" ? <Pending key="sync" label={labels[status]}/> : <span role="status">{labels[status]}</span>}
    {(status === "offline" || status === "failed") && <button type="button" onClick={retry}>Erneut versuchen</button>}
  </span>;
}
