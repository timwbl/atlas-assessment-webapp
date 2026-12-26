"use client";

import {
  blocksForSemester,
  DOWNLOAD_SEMESTERS,
  type SemesterId
} from "./summaryDownloads";
import type { Assessment } from "./types";
import { isEkpExercise } from "./ekpAltfragen";
import { studyProfileForLegacyId } from "./studyProgram";
import { assessmentMatchesLibraryBlock } from "./assessmentCatalog";

const STORAGE_KEY = "atlas-assessment-library-selection-v1";

export type AssessmentLibrarySelection = {
  semester: SemesterId;
  blockId: string;
  updatedAt: string;
};

export function loadAssessmentLibrarySelection(): AssessmentLibrarySelection | null {
  if (typeof window === "undefined") return null;

  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null") as Partial<AssessmentLibrarySelection> | null;
    if (!parsed?.semester || !parsed.blockId) return null;
    const blockExists = blocksForSemester(parsed.semester).some((block) => block.id === parsed.blockId);
    if (!blockExists) return null;
    return {
      semester: parsed.semester,
      blockId: parsed.blockId,
      updatedAt: parsed.updatedAt || new Date().toISOString()
    };
  } catch {
    return null;
  }
}

export function saveAssessmentLibrarySelection(semester: SemesterId, blockId: string): void {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
    semester,
    blockId,
    updatedAt: new Date().toISOString()
  }));
}

export function clearAssessmentLibrarySelection(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

export function exerciseLibraryHref(assessment: Pick<Assessment,"id"|"block"|"title"|"lectureCode">) {
  if (isEkpExercise(assessment.id)) return "/assessments?year=year4";
  const match = findAssessmentLibraryBlock(assessment);
  const year = match && studyProfileForLegacyId(match.semester)?.studyYear;
  return match && year ? `/assessments?year=${year}&semester=${match.semester}` : "/assessments";
}

export function rememberAssessmentLibrarySelectionFromAssessment(assessment: Pick<Assessment,"id"|"block"|"title"|"lectureCode">): void {
  const match = findAssessmentLibraryBlock(assessment);
  if (match) saveAssessmentLibrarySelection(match.semester, match.blockId);
}

function findAssessmentLibraryBlock(assessment: Pick<Assessment,"id"|"block"|"title"|"lectureCode">): { semester: SemesterId; blockId: string } | null {
  for (const semester of DOWNLOAD_SEMESTERS) {
    const block = blocksForSemester(semester.id).find((item) => assessmentMatchesLibraryBlock(assessment, item));
    if (block) return { semester: semester.id, blockId: block.id };
  }
  return null;
}
