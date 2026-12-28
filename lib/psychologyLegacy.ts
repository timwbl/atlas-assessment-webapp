import type { Assessment, AssessmentSummary, PsychologyPlacement } from "./types";
import { psychologyPlacement } from "./psychologyCatalog";

// The 6.6.1 importer retained IDs and codes but omitted the new placement field.
// Resolve just those editions, after checking their original content digest.
// No title parsing, rewrites of immutable revisions, or new learner-visible sets.
const courses = [
  ["standards", "Standards und Richtlinien", "", ["Standards1"]],
  ["irt", "IRT", "Item-Response-Theorie", ["IRT1", "IRT2", "IRT3", "IRT4"]],
  ["cfa", "CFA", "Konfirmatorische Faktorenanalyse", ["CFA1", "CFA2"]],
  ["mtmm", "Reliabilität und MTMM", "", ["MTMM1"]],
  ["fairness", "Testfairness und Messinvarianz", "", ["Fairness1"]],
  ["krit", "Krit", "Kriteriumsorientierte Diagnostik", ["Krit1", "Krit2"]],
  ["ml", "Machine Learning und Big Data", "", ["ML1"]]
] as const;

const legacy = new Map<string, { code: string; placement: PsychologyPlacement }>();
courses.forEach(([areaId, areaTitle, name, codes], area) => {
  for (const code of codes) {
    const lectureId = code.toLowerCase();
    const placement = psychologyPlacement({
      blockId: "diagnostik", blockTitle: "Diagnostik", blockOrder: 1, term: "HS2026",
      areaId, areaTitle, areaName: name || areaTitle, areaOrder: area + 1,
      lectureId, lectureOrder: legacy.size + 1
    });
    if (placement) legacy.set("psy_hs26_diag_" + lectureId, { code, placement });
  }
});

export function restoreCourse<T extends Assessment | AssessmentSummary>(item: T): T {
  if (item.psychology !== undefined || item.block !== "Psychologie") return item;
  const found = legacy.get(item.id);
  if (!found || item.lectureCode !== found.code) return item;
  const ids = "questions" in item ? item.questions.map(q => q.id) : item.questionIds;
  if (!ids.length || !ids.every(id => id.startsWith(item.id + "_q"))) return item;
  return { ...item, psychology: { ...found.placement } };
}
