"use client";

import { PracticeHistory } from "@/components/PracticeHistory";
import { ProgressFocus } from "@/components/ExamProgress";
import { ProgressTools } from "@/components/ProgressTools";
import { useProfileLearningData } from "@/components/mobile/useMobileLearningData";

export function DesktopProgress() {
  const data = useProfileLearningData();
  return (
    <main className="shell atlas-subpage-shell progress-desktop-page" id="top">
      <header className="atlas-subpage-hero">
        <h1 className="study-page-title">Fortschritt</h1>
      </header>
      <ProgressFocus learning={data} wrongCount={data.wrongCount} markedCount={data.markedCount}
        active={data.assessments.filter(a=>data.progress[a.id]?.activeSession).length}/>

      <PracticeHistory data={data} />
      <ProgressTools />
    </main>
  );
}
