import { blockRegistry, examBlocks, registeredBlock, type BlockTerm } from "./blockRegistry";
import { isEkpExercise } from "./ekpAltfragen";
import type { AssessmentSummary } from "./types";

export type StudyYear = "year1" | "year2" | "year3" | "year4";
export type StudySemester = "hs" | "fs";
export type ExamId = "eMC1" | "eMC2" | "eMC3" | "eMC4";
export type ExamPreparationMode = "semester" | "singleExam";

export type UserStudySettings = {
  studyYear: StudyYear | null;
  semester: StudySemester | null;
  examPreparation: {
    mode: ExamPreparationMode;
    selectedExams: ExamId[];
  };
  ariEnabled: boolean;
};

type ExamConfig = {
  label: string;
  blocks: readonly string[];
};

export type SemesterConfig = {
  label: string;
  shortLabel: string;
  exams: Partial<Record<ExamId, ExamConfig>>;
  defaultExamGroup: readonly ExamId[];
};

export const STUDY_PROGRAM_CONFIG = {
  year1: {
    label: "1. Studienjahr",
    available: true,
    semesters: {
      hs: {
        label: "1. Semester",
        shortLabel: "HS · eMC1/eMC2",
        exams: {
          eMC1: { label: "eMC1", blocks: examBlocks("year1", "eMC1").map(b => b.atlasId) },
          eMC2: { label: "eMC2", blocks: examBlocks("year1", "eMC2").map(b => b.atlasId) }
        },
        defaultExamGroup: ["eMC1", "eMC2"]
      },
      fs: {
        label: "2. Semester",
        shortLabel: "FS · eMC3/eMC4",
        exams: {
          eMC3: { label: "eMC3", blocks: examBlocks("year1", "eMC3").map(b => b.atlasId) },
          eMC4: { label: "eMC4", blocks: examBlocks("year1", "eMC4").map(b => b.atlasId) }
        },
        defaultExamGroup: ["eMC3", "eMC4"]
      }
    }
  },
  year2: {
    label: "2. Studienjahr",
    available: true,
    semesters: {
      hs: {
        label: "3. Fachsemester",
        shortLabel: "HS · eMC1",
        exams: {
          eMC1: {
            label: "eMC1",
            blocks: examBlocks("year2", "eMC1").map(b => b.atlasId)
          }
        },
        defaultExamGroup: ["eMC1"]
      },
      fs: {
        label: "4. Fachsemester",
        shortLabel: "FS · eMC2",
        exams: {
          eMC2: {
            label: "eMC2",
            blocks: examBlocks("year2", "eMC2").map(b => b.atlasId)
          }
        },
        defaultExamGroup: ["eMC2"]
      }
    }
  },
  year3: {
    label: "3. Studienjahr",
    available: true,
    semesters: {
      hs: {
        label: "5. Fachsemester",
        shortLabel: "HS · eMC1",
        exams: { eMC1: { label: "eMC1", blocks: examBlocks("year3", "eMC1").map(b => b.atlasId) } },
        defaultExamGroup: ["eMC1"]
      },
      fs: {
        label: "6. Fachsemester",
        shortLabel: "FS · eMC2",
        exams: { eMC2: { label: "eMC2", blocks: examBlocks("year3", "eMC2").map(b => b.atlasId) } },
        defaultExamGroup: ["eMC2"]
      }
    }
  },
  year4: {
    label: "4. Studienjahr",
    available: true,
    semesters: {}
  }
} as const;

export const STUDY_YEARS: Array<{ id: StudyYear; label: string; available: boolean }> = [
  { id: "year1", label: "1. Studienjahr", available: true },
  { id: "year2", label: "2. Studienjahr", available: true },
  { id: "year3", label: "3. Studienjahr", available: true },
  { id: "year4", label: "4. Studienjahr", available: true }
];

export function defaultStudySettings(ariEnabled = false): UserStudySettings {
  return {
    studyYear: null,
    semester: null,
    examPreparation: {
      mode: "semester",
      selectedExams: []
    },
    ariEnabled
  };
}

export function studySettingsForContent(settings: UserStudySettings, isAdmin: boolean): UserStudySettings {
  if (!isAdmin) return settings;
  return {
    ...settings,
    studyYear: null,
    semester: null,
    examPreparation: { mode: "semester", selectedExams: [] }
  };
}

export function semesterConfig(
  semester: StudySemester | null,
  studyYear: StudyYear | null = "year1"
): SemesterConfig | null {
  if (!semester || !studyYear) return null;
  const yearConfig = STUDY_PROGRAM_CONFIG[studyYear];
  if (!yearConfig.available || !("semesters" in yearConfig)) return null;
  return (yearConfig.semesters as Partial<Record<StudySemester, SemesterConfig>>)[semester] || null;
}

export function semestersForStudyYear(studyYear: StudyYear | null): StudySemester[] {
  if (!studyYear) return [];
  const yearConfig = STUDY_PROGRAM_CONFIG[studyYear];
  if (!yearConfig.available || !("semesters" in yearConfig)) return [];
  return (Object.keys(yearConfig.semesters) as StudySemester[]);
}

export function examsForSemester(
  semester: StudySemester | null,
  studyYear: StudyYear | null = "year1"
): ExamId[] {
  return [...(semesterConfig(semester, studyYear)?.defaultExamGroup || [])];
}

export function normalizeStudySettings(value: unknown, ariFallback = false): UserStudySettings {
  const record = isRecord(value) ? value : {};
  const studyYear = isStudyYear(record.studyYear) ? record.studyYear : null;
  const rawSemester = record.semester === "hs" || record.semester === "fs" ? record.semester : null;
  const semester = studyYear && rawSemester && semesterConfig(rawSemester, studyYear) ? rawSemester : null;
  const prep = isRecord(record.examPreparation) ? record.examPreparation : {};
  const validExams = examsForSemester(semester, studyYear);
  const selected = Array.isArray(prep.selectedExams)
    ? prep.selectedExams
      .map((item) => normalizeLegacyExamId(item, studyYear))
      .filter((item): item is ExamId => !!item && validExams.includes(item))
    : [];
  const mode: ExamPreparationMode = prep.mode === "singleExam" && selected.length === 1
    ? "singleExam"
    : "semester";

  return {
    studyYear,
    semester,
    examPreparation: {
      mode,
      selectedExams: semester
        ? mode === "singleExam" ? selected.slice(0, 1) : validExams
        : []
    },
    ariEnabled: typeof record.ariEnabled === "boolean" ? record.ariEnabled : ariFallback
  };
}

export function settingsForSemester(
  current: UserStudySettings,
  semester: StudySemester,
  studyYear: StudyYear = "year1"
): UserStudySettings {
  return {
    ...current,
    studyYear,
    semester,
    examPreparation: {
      mode: "semester",
      selectedExams: examsForSemester(semester, studyYear)
    }
  };
}

export function selectedExamIds(settings: UserStudySettings): ExamId[] {
  if (!settings.studyYear || !settings.semester) return [];
  if (settings.examPreparation.mode === "singleExam" && settings.examPreparation.selectedExams.length) {
    return settings.examPreparation.selectedExams.slice(0, 1);
  }
  return examsForSemester(settings.semester, settings.studyYear);
}

export function selectedBlockIds(settings: UserStudySettings): string[] {
  const config = semesterConfig(settings.semester, settings.studyYear);
  if (!settings.studyYear || !config) return [];
  return selectedExamIds(settings).flatMap((exam) => config.exams[exam]?.blocks || []);
}

export function examForBlock(block: string): ExamId | null {
  const id = normalizedBlockId(block);
  return registeredBlock(id)?.exam ?? null;
}

export function blockIdForContent(
  value: { block?: string; title?: string; lectureCode?: string } | string
): string | null {
  if (typeof value === "string") return normalizedBlockId(value);
  return normalizedBlockId(value.block || "")
    || normalizedBlockId(value.title || "")
    || normalizedBlockId(value.lectureCode || "");
}

// The fourth year has one EKP semester and no teaching blocks.
export function dailyTrainingScope(item:Pick<AssessmentSummary,"id"|"title"|"block"|"lectureCode">) {
  return isEkpExercise(item.id) ? item.id : blockIdForContent(item);
}

export function examForContent(
  value: { block?: string; title?: string; lectureCode?: string } | string
): ExamId | null {
  const blockId = blockIdForContent(value);
  return blockId ? examForBlock(blockId) : null;
}

export function normalizedBlockId(value: string): string | null {
  const known = registeredBlock(value);
  if (known) return known.atlasId;
  const normalized = normalizeText(value);
  if (/^(?:hs|fs)\d{4} block /.test(normalized)) return null;
  const scoped = normalized.match(/\b(?:j|sj|year\s*)([2-9])\s*(?:block|tb)\s*(\d+[ab]?)\b/)
    || normalized.match(/\b([2-9])\.\s*(?:studien)?jahr[\s\S]*?\b(?:block|tb)\s*(\d+[ab]?)\b/);
  if (scoped) return registeredBlock(`j${scoped[1]}-block${scoped[2]}`)?.atlasId ?? null;
  if (/\b(?:(?:j|sj|year\s*)[2-9]|[2-9]\.\s*(?:studien)?jahr)\b/.test(normalized)) return null;
  const topic = normalized.match(/\btb\s*(\d+[ab]?)\b/);
  if (topic) return registeredBlock("tb" + topic[1])?.atlasId ?? null;

  const match = normalized.match(/\bblock\s*([1-9])\b/) || normalized.match(/^([1-9])$/);
  return match ? `block${match[1]}` : null;
}

export function studySemesterForLegacyId(value: string): StudySemester | null {
  return studyProfileForLegacyId(value)?.semester || null;
}

export function studyProfileForLegacyId(value: string): { studyYear: StudyYear; semester: StudySemester } | null {
  const block = blockRegistry.find(b => b.term === value);
  return block ? { studyYear: block.studyYear, semester: value.startsWith("HS") ? "hs" : "fs" } : null;
}

export function legacySemesterId(
  value: StudySemester | null,
  studyYear: StudyYear | null = "year1"
): BlockTerm | null {
  if (!value || !studyYear) return null;
  return blockRegistry.find(b => b.studyYear === studyYear && b.term.startsWith(value.toUpperCase()))?.term ?? null;
}

// EKP has one public exercise set across the entire year. Keep this scope
// distinct from the dated semesters used for downloads and study settings.
export function practiceCatalogId(value: StudySemester | null, year: StudyYear | null) {
  return year === "year4" ? "EKP" : legacySemesterId(value, year) || "";
}

export function matchesStudyProfile(
  assessment: Pick<AssessmentSummary, "block" | "title" | "lectureCode"> & {id?:string},
  settings: UserStudySettings,
  options: { altfragen?: boolean } = {}
): boolean {
  if (isThreeDContent(assessment)) return false;
  const altfragen = isAltfragenValue(assessment.block);
  if (options.altfragen ? !altfragen : altfragen) return false;
  if (!options.altfragen && settings.studyYear==="year4") return isEkpExercise(assessment.id);
  if (!options.altfragen && isEkpExercise(assessment.id)) return !settings.studyYear;
  if (!settings.studyYear || !settings.semester) return true;

  const blockId = blockIdForContent(assessment);
  if (!blockId) {
    return false;
  }
  return selectedBlockIds(settings).includes(blockId);
}

export function isAltfragenValue(value: string): boolean {
  const normalized = normalizeText(value);
  return normalized.includes("altfragen")
    || normalized.includes("altfrage")
    || normalized.includes("alte fragen");
}

export function isThreeDContent(value: { block?: string; title?: string; lectureCode?: string } | string): boolean {
  const source = typeof value === "string"
    ? value
    : [value.block, value.title, value.lectureCode].filter(Boolean).join(" ");
  const normalized = normalizeText(source);
  return normalized.includes("3d-mc")
    || normalized.includes("3d mc")
    || normalized.includes("3d anatomie")
    || normalized.includes("three_d");
}

export function semesterPeriod(now = new Date()): { id: string; semester: StudySemester } | null {
  const time = now.getTime();
  const year = now.getFullYear();
  if (!Number.isFinite(time) || year < 2024 || year > 2100) return null;
  const month = now.getMonth();
  const semester: StudySemester = month >= 8 || month === 0 ? "hs" : "fs";
  const academicYear = semester === "hs" && month === 0 ? year - 1 : year;
  return { id: `${academicYear}-${semester}`, semester };
}

export function semesterHeading(settings: UserStudySettings): string {
  if (!settings.studyYear) return "Alle Inhalte";
  const year = STUDY_PROGRAM_CONFIG[settings.studyYear];
  const config = semesterConfig(settings.semester, settings.studyYear);
  return config ? `${year.label} · ${config.label}` : year.label;
}

export function examLabel(exam: ExamId | string | null | undefined): string {
  if (!exam) return "";
  for (const year of STUDY_YEARS) {
    if (!year.available) continue;
    for (const semester of semestersForStudyYear(year.id)) {
      const config = semesterConfig(semester, year.id);
      const label = config?.exams[exam as ExamId]?.label;
      if (label) return label;
    }
  }
  return String(exam);
}

function isStudyYear(value: unknown): value is StudyYear {
  return value === "year1" || value === "year2" || value === "year3" || value === "year4";
}

function isExamId(value: unknown): value is ExamId {
  return value === "eMC1" || value === "eMC2" || value === "eMC3" || value === "eMC4";
}

function normalizeLegacyExamId(value: unknown, studyYear: StudyYear | null): ExamId | null {
  if (typeof value !== "string") return null;
  if (studyYear === "year2" && value === "j2MC1") return "eMC1";
  if (studyYear === "year2" && value === "j2MC2") return "eMC2";
  return isExamId(value) ? value : null;
}

// Historical attempts remain in the account, but fixed 60-question sets are retired.
export function retiredSimulationExam(id?: string): ExamId | undefined {
  if (id === "assessment_pruefungssimulationen_emc3_total_60_v1") return "eMC3";
  if (id === "assessment_pruefungssimulationen_emc4_total_60_v1") return "eMC4";
}

function normalizeText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
