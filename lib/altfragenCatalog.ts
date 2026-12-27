import { EKP_CATALOG, ekpCatalog } from "./ekpAltfragen";
import { blockHref } from "./blockNavigation";
import { registeredBlock } from "./blockRegistry";
import { managedCatalog } from "./managedAltfragen";
import { blockColor } from "./blockColors";
import { isYearOneCatalog, mc1Catalog, mc1CatalogBlockLabel } from "./mc1Altfragen";
import { examForBlock, examsForSemester, type StudyYear, type ExamId } from "./studyProgram";
import type { AssessmentSummary } from "./types";

export type AltfragenExamId = ExamId | typeof EKP_CATALOG.title;

type Catalog = Pick<AssessmentSummary, "id" | "block" | "title" | "lectureCode">;

function normalizedLabel(value: string): string {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function legacyBlock(value: string): string | null {
  const label = normalizedLabel(value).replace(/[_-]+/g, " ");
  const match = label.match(/^(?:alt(?:fragen)?[\s·]+)?((?:(?:j|year\s*)[23]\s+)?(?:block|tb)\s*\d+[ab]?)(?:\s*·.+)?$/);
  return match ? registeredBlock(match[1])?.atlasId ?? null : null;
}

export function isProtectedAltfragenCatalog(id: string): boolean {
  return isYearOneCatalog(id) || !!ekpCatalog(id) || !!mc1Catalog(id) || !!managedCatalog(id) || !!examPool(id);
}

export function altfragenCatalogBlocks(assessment: Catalog): readonly string[] {
  if (!!ekpCatalog(assessment.id)) return [];
  if (isYearOneCatalog(assessment.id)) return [registeredBlock(assessment.id)!.atlasId];
  const known = mc1Catalog(assessment.id);
  if (known) return known.blocks;
  const slot = managedCatalog(assessment.id);
  if (slot) return [slot.blockId];

  const labels = [assessment.block, assessment.title, assessment.lectureCode];
  const mixed = labels.some((value) => {
    const label = normalizedLabel(value);
    return /\b(blockubergreifend|blockuebergreifend|blocke|bloecke|querschnitt|mischserie|gemischt)\b/.test(label)
      || /\b(?:block|tb)\s*\d+[ab]?\s*(?:[-–—/,+&]|und\b|oder\b|bis\b)\s*(?:(?:block|tb)\s*)?\d/.test(label);
  });
  if (mixed) return [];

  const candidates = [...new Set(labels.map(legacyBlock).filter((id): id is string => !!id))];
  if (candidates.length <= 1) return candidates;
  const [explicitYear] = candidates.filter((id) => id.startsWith("j"));
  if (candidates.length === 2 && explicitYear && candidates.includes(explicitYear.slice(3))) {
    return [explicitYear];
  }
  return [];
}

export function altfragenCatalogExam(assessment: Catalog): AltfragenExamId | null {
  if (!!ekpCatalog(assessment.id)) return EKP_CATALOG.title;
  const exams = [...new Set(altfragenCatalogBlocks(assessment).map(examForBlock))];
  return exams.length === 1 ? exams[0] : null;
}

export function altfragenCatalogBlockLabel(assessment: Catalog): string | null {
  const knownLabel = mc1CatalogBlockLabel(assessment.id);
  if (knownLabel) return knownLabel;
  const [block] = altfragenCatalogBlocks(assessment);
  return block ? `Block ${registeredBlock(block)!.number}` : null;
}

export function altfragenBlockAccent(blocks: readonly string[]): string {
  const ids = [...new Set(blocks)];
  return blockColor(ids.length === 1 ? ids[0] : "Altfragen");
}

export function altfragenExams(year: StudyYear): AltfragenExamId[] {
  if (year === "year4") return ["EKP"];
  return [...new Set([...examsForSemester("hs", year), ...examsForSemester("fs", year)])];
}

export function blockMatchesExam(id: string, year: StudyYear, exam: AltfragenExamId): boolean {
  const block = registeredBlock(id);
  return block?.studyYear === year && block.exam === exam;
}

export function catalogMatchesExam(item: Catalog, year: StudyYear, exam: AltfragenExamId): boolean {
  if (ekpCatalog(item.id)) return year === "year4" && exam === "EKP";
  const blocks = altfragenCatalogBlocks(item);
  return blocks.length > 0 && blocks.every((id) => blockMatchesExam(id, year, exam));
}

export const ROUND_SIZE = 20;

export function examPoolId(year: StudyYear, exam: AltfragenExamId) {
  return `altfragen_mix_${year}_${exam}`;
}

export function examPool(id: string) {
  const match = /^altfragen_mix_(year[123])_(eMC[1-4])$/.exec(id);
  if (!match) return null;
  const year = match[1] as StudyYear;
  const exam = match[2] as ExamId;
  return altfragenExams(year).includes(exam) ? { year, exam } : null;
}

export function randomRoundUrl(id: string) {
  return `/quiz/${encodeURIComponent(id)}?mode=training&quick=random&limit=${ROUND_SIZE}&origin=altfragen`;
}

export function examSelection(item: Catalog) {
  const pool = examPool(item.id);
  const blocks = altfragenCatalogBlocks(item);
  const block = registeredBlock(blocks[0]);
  if (!pool && blocks.length === 1 && block) return blockHref("past",block);
  const exam = pool?.exam || altfragenCatalogExam(item);
  const year = pool?.year || (ekpCatalog(item.id) ? "year4" : block?.studyYear);
  return exam && year ? `/altfragen?year=${year}&exam=${exam}` : "/altfragen";
}
