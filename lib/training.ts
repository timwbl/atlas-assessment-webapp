import { fisherYatesShuffle } from "./sessionQuestions";
import type { QuestionStat, QuickTrainingType } from "./types";

export const confidenceLabels = { guess: "Geraten", unsure: "Unsicher", sure: "Sicher" };
export function isWeak(stat?: QuestionStat) {
  return !!stat?.seen && (stat.lastCorrect === false || stat.confidence === "guess" || stat.confidence === "unsure");
}
export function due(stat: QuestionStat, now: number) {
  return !!stat.lastAnsweredAt && Date.parse(stat.lastAnsweredAt) + 10 * 86400000 <= now;
}
function mastered(stat: QuestionStat) {
  return stat.correct >= 2 && stat.lastCorrect && !isWeak(stat);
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
