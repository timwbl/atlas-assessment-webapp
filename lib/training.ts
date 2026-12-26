import { fisherYatesShuffle } from "./sessionQuestions";
import type { AssessmentProgress, QuestionStat, QuickTrainingType } from "./types";

export const confidenceLabels = { guess: "Geraten", unsure: "Unsicher", sure: "Sicher" };
export function isWeak(stat?: QuestionStat) {
  return !!stat?.seen && (stat.lastCorrect === false || stat.confidence === "guess" || stat.confidence === "unsure");
}
export function matchesReview(stat:QuestionStat|undefined,kind:QuickTrainingType,unsureOnly=false) {
  if (unsureOnly) return !!stat?.seen && (stat.confidence==="unsure" || stat.confidence==="guess");
  return kind==="marked" ? !!stat?.markedForReview : kind==="wrong" && stat?.lastCorrect===false;
}
export function roundCounts(sources: {id: string; questionIds: string[]}[],
  progress: Record<string, AssessmentProgress | null | undefined>, limit = 20) {
  let total = 0, unseen = 0, weak = 0;
  for (const source of sources) {
    const stats = progress[source.id]?.questionStats;
    for (const id of source.questionIds) {
      const stat = stats?.[id];
      total++;
      if (!stat?.seen) unseen++;
      else if (isWeak(stat)) weak++;
    }
  }
  return { random: Math.min(limit,total), adaptive: Math.min(limit,total),
    unseen: Math.min(limit,unseen), weak: Math.min(limit,weak) };
}

export const stages = ["Ungesehen","Unsicher","In Bearbeitung","Gefestigt","Wieder fällig"] as const;
export type Stage = typeof stages[number];
const day = 86400000;
export function due(stat: QuestionStat, now: number) {
  if (!stat.seen) return false;
  return stat.nextReviewAt ? Date.parse(stat.nextReviewAt) <= now
    : !!stat.lastAnsweredAt && Date.parse(stat.lastAnsweredAt) + 10 * day <= now;
}
function mastered(stat: QuestionStat) {
  return (stat.spacedCorrect || 0) >= 2 && stat.lastCorrect && !isWeak(stat);
}
export function learningStage(stat?: QuestionStat, now=Date.now()): Stage {
  if (!stat?.seen) return "Ungesehen";
  if (isWeak(stat)) return "Unsicher";
  if (due(stat,now)) return "Wieder fällig";
  return mastered(stat) ? "Gefestigt" : "In Bearbeitung";
}
export function needsReview(stat:QuestionStat|undefined, now=Date.now()) {
  return !!stat && (stat.markedForReview || stat.priority==="high" || isWeak(stat) || due(stat,now));
}

// An early correct repetition neither increases the interval nor postpones the due date.
export function afterAnswer(stat:QuestionStat,correct:boolean,confidence:QuestionStat["confidence"],at:string) {
  const now = Date.parse(at);
  const next = (days:number) => new Date(now+days*day).toISOString();
  if (!correct || confidence==="guess" || confidence==="unsure") {
    return {spacedCorrect:0, lastCreditAt:undefined, nextReviewAt:next(1)};
  }
  const earned = stat.spacedCorrect || 0;
  if (earned && stat.lastCreditAt && (now-Date.parse(stat.lastCreditAt)<day || !due(stat,now))) {
    return {spacedCorrect:earned, lastCreditAt:stat.lastCreditAt, nextReviewAt:stat.nextReviewAt};
  }
  const delays = [1,3,7,14,30];
  return {spacedCorrect:earned+1,lastCreditAt:at,nextReviewAt:next(delays[Math.min(earned,delays.length-1)])};
}
export function chooseRound<T>(items: T[], lookup: (item:T) => QuestionStat | undefined,
  kind: QuickTrainingType, limit = 20, now = Date.now()) {
  const groups: T[][] = [[], [], [], [], []];
  const ranked = fisherYatesShuffle(items).map(item => ({item, stat: lookup(item)}));
  if (kind === "random") return ranked.slice(0,limit).map(row => row.item);
  for (const {item,stat} of ranked) {
    const bucket = !stat?.seen ? 0 : isWeak(stat) ? 1 : due(stat,now) ? 2 : mastered(stat) ? 3 : 4;
    groups[bucket].push(item);
  }
  const weight = (item:T) => {
    const s = lookup(item);
    return s?.lastCorrect === false ? s.confidence === "sure" ? 3 : 2 : 1;
  };
  groups[1].sort((a,b) => weight(b)-weight(a));
  if (kind === "weak" || kind === "unseen") return groups[kind === "weak" ? 1 : 0].slice(0,limit);
  const counts = [8,6,4,2,0].map(count => Math.floor(count * limit / 20));
  const selected = groups.flatMap((group,i) => group.splice(0,counts[i]));
  const rest = [1,2,0,4,3].flatMap(i => groups[i]);
  return fisherYatesShuffle([...selected,...rest.slice(0,limit-selected.length)]);
}
