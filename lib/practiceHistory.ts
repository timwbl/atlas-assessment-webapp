import { currentQuestionStats } from "./currentQuestionStats";
import { blockIdForContent, examForBlock } from "./studyProgram";
import { formatBlockLabel } from "./blockLabels";
import type { AssessmentProgress, AssessmentSummary } from "./types";

export const views = { recent: "Zuletzt", running: "Laufend", wrong: "Fehler", marked: "Markiert" };
export type PracticeView = keyof typeof views;

const stamp = (date?: string) => Date.parse(date || "") || 0;

export function practiceHistory(assessments: AssessmentSummary[], progress: Record<string, AssessmentProgress>) {
  return assessments.flatMap(assessment => {
    const result = progress[assessment.id];
    if (!result) return [];
    const stats = currentQuestionStats(assessment.questionIds, result);
    const seen = Math.min(assessment.questionCount, stats.filter(stat => stat.seen > 0).length);
    const wrong = stats.filter(stat => stat.lastCorrect === false).length;
    const marked = stats.filter(stat => stat.markedForReview).length;
    const session = result.activeSession;
    const last = stats.reduce((max, stat) => Math.max(max, stamp(stat.lastAnsweredAt)),
      Math.max(stamp(result.lastAttemptAt), stamp(session?.lastOpenedAt)));
    if (!last && !seen && !marked && !session) return [];
    const block = blockIdForContent(assessment);
    const year = block?.startsWith("j2-") ? "2. Jahr" : block ? "1. Jahr" : null;
    const meta = [year, formatBlockLabel(assessment.block), block && examForBlock(block), assessment.lectureCode]
      .filter(Boolean).join(" · ");
    return [{ assessment, meta, last, seen, wrong, marked, session, score: result.lastScore ?? null }];
  }).sort((a, b) => b.last - a.last || a.assessment.title.localeCompare(b.assessment.title, "de"));
}

export function practiceView(rows: ReturnType<typeof practiceHistory>, view: PracticeView) {
  if (view === "recent") return rows;
  if (view === "running") return rows.filter(row => row.session);
  return rows.filter(row => row[view] > 0).sort((a, b) => b[view] - a[view] || b.last - a.last);
}
