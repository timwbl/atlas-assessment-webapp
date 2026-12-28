import { psychologyId } from "./studyArea";
import type { AssessmentSummary, PsychologyPlacement } from "./types";

// The path never comes from a title, from a medical block alias or from a filename.
const key = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9][a-z0-9_-]{0,99}$/.test(v);
const label = (v: unknown): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= 160 && !/[\u0000-\u001f\u007f]|::/.test(v);
const ordinal = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

export function psychologyPlacement(raw: unknown): PsychologyPlacement | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const { blockId, blockTitle, blockOrder, term, areaId, areaTitle, areaName, areaOrder, lectureId, lectureOrder } =
    raw as Record<string, unknown>;
  if (!key(blockId) || !key(areaId) || !key(lectureId) ||
      (term !== undefined && (typeof term !== "string" || !/^(?:HS|FS)\d{4}$/.test(term))) ||
      !label(blockTitle) || !label(areaTitle) || (areaName !== undefined && !label(areaName)) ||
      !ordinal(blockOrder) || !ordinal(areaOrder) || !ordinal(lectureOrder)) return;
  return {
    blockId, blockTitle: blockTitle.trim(), blockOrder, ...(term ? {term} : {}), areaId, areaTitle: areaTitle.trim(),
    ...(typeof areaName === "string" ? {areaName: areaName.trim()} : {}), areaOrder, lectureId, lectureOrder
  };
}

export function courseLabel(x: Pick<PsychologyPlacement, "blockTitle" | "term">) {
  return x.term ? x.blockTitle + " · " + x.term : x.blockTitle;
}

export function psychologyOrder(a: AssessmentSummary, b: AssessmentSummary) {
  const x = a.psychology, y = b.psychology;
  if (x && !y) return -1;
  if (y && !x) return 1;
  return (x && y && (x.blockOrder - y.blockOrder || x.blockId.localeCompare(y.blockId) ||
    x.areaOrder - y.areaOrder || x.areaId.localeCompare(y.areaId) || x.lectureOrder - y.lectureOrder)) ||
    a.lectureCode.localeCompare(b.lectureCode, "de-CH", { numeric: true }) || a.id.localeCompare(b.id);
}

export function placementConflict(candidate: AssessmentSummary, existing: AssessmentSummary[]) {
  const x = candidate.psychology;
  const ids = new Set(candidate.questionIds);
  for (const peer of existing) {
    if (peer.id === candidate.id) continue;
    if (peer.questionIds.some((id) => ids.has(id))) return "Eine Frage gehört bereits zu einer anderen Übung.";
    const y = peer.psychology;
    if (!x || !y) continue;
    if (x.blockId !== y.blockId) {
      if (x.blockOrder === y.blockOrder || courseLabel(x) === courseLabel(y)) return "Der Block ist nicht eindeutig.";
      continue;
    }
    if (x.blockTitle !== y.blockTitle || x.blockOrder !== y.blockOrder || x.term !== y.term)
      return "Name, Semester und Reihenfolge müssen innerhalb eines Kurses übereinstimmen.";
    if (x.lectureId === y.lectureId || candidate.lectureCode.toLowerCase() === peer.lectureCode.toLowerCase())
      return "Für diese Vorlesung existiert bereits eine Übung mit anderer Kennung.";
    if (x.areaId !== y.areaId) {
      if (x.areaOrder === y.areaOrder || x.areaTitle === y.areaTitle) return "Das Fachgebiet ist nicht eindeutig.";
      continue;
    }
    if (x.areaTitle !== y.areaTitle || x.areaOrder !== y.areaOrder || x.areaName !== y.areaName)
      return "Das Fachgebiet hat bereits eine andere Bezeichnung oder Reihenfolge.";
    if (x.lectureOrder === y.lectureOrder) return "Diese Position im Fachgebiet ist bereits vergeben.";
  }
}

export type PsychologyArea = {
  key: string;
  placement: PsychologyPlacement;
  items: AssessmentSummary[];
};
export type PsychologyBlock = { id: string; title: string; areas: PsychologyArea[] };

export function psychologyGroups(catalog: AssessmentSummary[]) {
  const blocks = new Map<string, PsychologyBlock>();
  const areas = new Map<string, PsychologyArea>();
  const legacy: AssessmentSummary[] = [];
  for (const item of [...catalog].sort(psychologyOrder)) {
    if (!psychologyId(item.id) || item.block !== "Psychologie") continue;
    const x = item.psychology;
    if (!x) { legacy.push(item); continue; }
    let block = blocks.get(x.blockId);
    if (!block) {
      block = { id: x.blockId, title: courseLabel(x), areas: [] };
      blocks.set(x.blockId, block);
    }
    const key = x.blockId + "/" + x.areaId;
    let area = areas.get(key);
    if (!area) {
      area = { key, placement: x, items: [] };
      areas.set(key, area);
      block.areas.push(area);
    }
    area.items.push(item);
  }
  return { blocks: Array.from(blocks.values()), legacy };
}

export function areaLabel(x: PsychologyPlacement) {
  return x.areaName && x.areaName !== x.areaTitle ? x.areaName + " (" + x.areaTitle + ")" : x.areaTitle;
}

export function psychologyLibraryLink(x?: PsychologyPlacement) {
  return "/psychology/assessments" + (x ? "?gebiet=" + encodeURIComponent(x.blockId + "/" + x.areaId) : "");
}

export function matchesPsychology(item: AssessmentSummary, query: string) {
  if (item.block !== "Psychologie" || !psychologyId(item.id)) return false;
  const x = item.psychology;
  const norm = (s: string) => s.toLocaleLowerCase("de-CH").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const text = norm([x?.blockTitle, x?.term, x?.areaName, x?.areaTitle, item.lectureCode, item.title, ...item.tags].join(" "));
  return norm(query).split(" ").every((word) => text.includes(word));
}
