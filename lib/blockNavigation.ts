import type { StudyBlock } from "./blockRegistry";

export const blockAreas = [
  { id: "exercises", path: "/assessments", label: "Übungen", icon: "book" },
  { id: "past", path: "/altfragen", label: "Altfragen", icon: "archive" },
  { id: "files", path: "/downloads", label: "Unterlagen", icon: "folder" },
  { id: "progress", path: "/progress/exams", label: "Fortschritt", icon: "chart" },
] as const;
export type BlockArea = (typeof blockAreas)[number]["id"];

export function blockTermId(block: StudyBlock) {
  return block.studyYear + "-" + block.term.slice(0, 2).toLowerCase();
}

export function blockHref(area: BlockArea, block: StudyBlock, detail = true) {
  const { term, studyYear, exam, id } = block;
  const params =
    area === "progress"
      ? new URLSearchParams({ term: blockTermId(block), exam })
      : area === "past"
        ? new URLSearchParams({ year: studyYear, exam })
        : new URLSearchParams({ year: studyYear, semester: term, exam: "all" });
  if (detail) params.set("focus", id);
  return blockAreas.find((a) => a.id === area)!.path + "?" + params;
}
