import type { AssessmentProgress, QuestionStat } from "./types";

// Archived answers stay in the learner's history. Only current question IDs
// contribute to coverage, errors and flags on cards for this edition.
export function currentQuestionStats(questionIds: readonly string[], progress?: AssessmentProgress | null): QuestionStat[] {
  const stats = progress?.questionStats;
  if (!stats) return [];
  const active: QuestionStat[] = [];
  for (const id of new Set(questionIds)) {
    if (stats[id]) active.push(stats[id]);
  }
  return active;
}
