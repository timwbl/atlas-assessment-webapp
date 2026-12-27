import "server-only";
import {pinSources} from "./editorial/storage";
import { catalogMatchesExam, examPool } from "./altfragenCatalog";
import { loadRoundCandidates } from "./serverAssessments";
import { loadManagedCatalogs } from "./serverManagedAltfragen";
import { loadMc1Catalogs, loadYearOneCatalogs } from "./serverMc1Altfragen";
import { examLabel, isAltfragenValue, isThreeDContent, STUDY_PROGRAM_CONFIG } from "./studyProgram";
import type { Assessment } from "./types";

// Use the same year and exam predicate as the library. EKP keeps its two separate pools.
export async function loadExamPool(id: string,versions?:Record<string,string>): Promise<Assessment | null> {
  const pool = examPool(id);
  if (!pool) return null;
  const { year, exam } = pool;
  const [files, protectedCatalogs] = await Promise.all([
    loadRoundCandidates(),
    year === "year1" ? loadYearOneCatalogs() : year === "year2" && exam === "eMC1" ? loadMc1Catalogs() : loadManagedCatalogs(year, exam)
  ]);
  const current = [...files, ...protectedCatalogs]
    .filter((item) => item.active !== false && isAltfragenValue(item.block) && !isThreeDContent(item)
      && catalogMatchesExam(item, year, exam));
  const sources=await pinSources(current,versions);
  if (!sources.length) return null;

  const seen = new Set<string>();
  const questions = sources.flatMap((source) => source.questions.flatMap((question) => {
    const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
    const identity = JSON.stringify([question.type, normalize(question.stem), question.images?.map((image) => image.src),
      question.options.map((option) => normalize(option.text)).sort()]);
    if (seen.has(identity)) return [];
    seen.add(identity);
    return [{
      ...question,
      // Keep composite IDs of previously answered mixed rounds stable.
      id: `${question.id.match(/^(altfragen_j2_mc1_mischserie_[ab])_/)?.[1] || source.id}:${question.id}`,
      learningObjectiveId: `${source.id}:${question.learningObjectiveId}`,
      ...(source.contentVersion?{sourceVersion:source.contentVersion}:{}),
      sourceAssessmentId: source.id,
      sourceQuestionId: question.id
    }];
  }));

  return {
    id, block: "Altfragen", lectureCode: examLabel(exam),
    title: `${examLabel(exam)} · ${STUDY_PROGRAM_CONFIG[year].label}`,
    sourceSummary: "Zufällige Altfragen aus allen Katalogen dieser Prüfung.",
    learningObjectives: sources.flatMap((source) => source.learningObjectives.map((item) =>
      ({ ...item, id: `${source.id}:${item.id}` }))),
    questions
  };
}
