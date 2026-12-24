import { isAltfragenBlock } from "../altfragenBlock";
import { altfragenCatalogBlocks, examPool, isProtectedAltfragenCatalog } from "../altfragenCatalog";
import { isEkpSelfTest } from "../ekpAltfragen";
import { practiceBlock, practiceScope } from "../practicePool";
import { roundExam } from "../readinessCatalog";
import type { Assessment, QuickTrainingType, QuizMode } from "../types";
import type { Round } from "./tracker";

// A pre-migration session has no UUID. Its immutable start and original catalog
// give all synchronized devices the same key. Never use a cloud revision as ID.
export function restoredKey(catalog: string, started: string, existing?: string) {
  return existing || ("legacy-" + Date.parse(started) + "-" + catalog.replace(/[^a-zA-Z0-9_.:-]/g,"_").slice(0,170));
}

export function roundMetadata(item: Assessment, id: string, mode: QuizMode, quick: QuickTrainingType): Round {
  const day = item.id.startsWith("atlas_day_");
  const practice = practiceScope(item.id);
  const source = day ? item.questions[0]?.sourceAssessmentId : undefined;
  const self = isEkpSelfTest(source || item.id);
  const past = isAltfragenBlock(item.block) || isProtectedAltfragenCatalog(item.id);
  const short = day && item.title.startsWith("Kurzrunde");
  const scope = roundExam(item);
  const blocks = past ? altfragenCatalogBlocks(item) : [];
  const block = (practice?.block || (past ? (blocks.length === 1 ? blocks[0] : undefined) : practiceBlock(item))) || undefined;
  const kind = self ? "self" : day ? "daily" : practice ? "practice" : past ? "past" : "questions";
  const catalog = short ? "daily:"+(block || scope?.exam || "mixed") : source || item.id;
  const code = item.lectureCode?.trim();
  const title = (!practice && !past && !short && code && !item.title.startsWith(code) ? code+" · " : "") + item.title;
  return {
    id, catalog: catalog.slice(0,180), title: title.trim().slice(0,160) || "Übung",
    kind, mode, quick: short || examPool(item.id) ? "random" : quick,
    year: scope ? Number(scope.term.year.slice(-1)) : undefined, semester: scope?.term.semester || undefined,
    block: block || (blocks.length>1 || practice || examPool(item.id) ? "mixed" : undefined), exam: scope?.exam
  };
}
