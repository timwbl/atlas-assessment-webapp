"use client";

import { PracticeHistory } from "@/components/PracticeHistory";
import { ProgressFocus } from "@/components/ExamProgress";
import { ProgressTools } from "@/components/ProgressTools";
import { useMobileLearningData } from "./useMobileLearningData";

export function MobileProgress() {
  const data = useMobileLearningData();
  return (
    <main className="mobile-action-page mobile-only" id="top">
      <header className="mobile-action-header">
        <h1>Lernfortschritt</h1>
      </header>
      <ProgressFocus learning={data} wrongCount={data.wrongCount} markedCount={data.markedCount}
        active={data.assessments.filter(a=>data.progress[a.id]?.activeSession).length}/>

      <PracticeHistory data={data} />
      <ProgressTools />
    </main>
  );
}
