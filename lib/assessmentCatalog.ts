import type { Assessment, AssessmentSubject, AssessmentSummary } from "./types";
import { registeredBlock } from "./blockRegistry";
import { normalizedBlockId } from "./studyProgram";

export const ASSESSMENT_SUBJECTS: readonly AssessmentSubject[] = [
  "Embryologie",
  "Histologie",
  "Physiologie",
  "Biochemie",
  "Chemie",
  "Physik",
  "Public Health / Epidemiologie",
  "Psychosoziale Medizin",
  "Medical Humanities",
  "Sonstiges"
];

type AssessmentCatalogItem = Pick<
  Assessment | AssessmentSummary,
  "id" | "lectureCode" | "title" | "block" | "sourceSummary" | "subject"
>;

export type AssessmentSortKey = {
  group: string;
  number: number;
  title: string;
  recognized: boolean;
};

const CODE_GROUP_ORDER = ["KV", "KVB", "KVC", "KVP", "SV", "FP"];
// HS2027 is the registered fifth semester. Preserve older imports and their revisions.
export function isThirdYearAutumn(block?: string) {
  return registeredBlock(block)?.term === "HS2027";
}

const AUTUMN_SUBJECTS: Array<[AssessmentSubject, string[]]> = [
  ["Pathologie", ["pathologie", "pathology"]],
  ["Pathophysiologie", ["pathophysiologie", "pathophysiology"]],
  ["Pharmakologie", ["pharmakologie", "pharmacology"]],
  ["Klinische Epidemiologie", ["klinische epidemiologie", "clinical epidemiology"]],
  ["Mikrobiologie", ["mikrobiologie", "microbiology"]],
  ["Immunologie", ["immunologie", "immunology"]],
  ["Hämatologie", ["hamatologie", "haematologie", "hematology", "haematology"]],
  ["Radiologie", ["radiologie", "radiology"]],
  ["Radioonkologie", ["radioonkologie", "radio onkologie", "radiation oncology"]],
  ["Labormedizin", ["labormedizin", "laboratory medicine"]],
  ["Kardiologie", ["kardiologie", "cardiology"]],
  ["Angiologie", ["angiologie", "angiology"]],
  ["Nephrologie", ["nephrologie", "nephrology"]],
  ["Pneumologie", ["pneumologie", "pulmonology"]],
  ["Infektiologie", ["infektiologie", "infectious diseases"]],
];

const extendedSubjects = [...ASSESSMENT_SUBJECTS.slice(0, -1), ...AUTUMN_SUBJECTS.map(([name]) => name), "Sonstiges"] as const;

export function assessmentSubjectsForBlock(block: string): readonly AssessmentSubject[] {
  return isThirdYearAutumn(block) ? extendedSubjects : ASSESSMENT_SUBJECTS;
}

const SUBJECT_ALIASES: Array<[AssessmentSubject, string[]]> = [
  ["Embryologie", ["embryologie", "embryology", "anatomie", "anatomy"]],
  ["Histologie", ["histologie", "histology"]],
  ["Physiologie", ["physiologie", "physiology"]],
  ["Biochemie", ["biochemie", "biochemistry"]],
  ["Chemie", ["chemie", "chemistry"]],
  ["Physik", ["physik", "physics"]],
  ["Public Health / Epidemiologie", ["public health", "epidemiologie", "epidemiology"]],
  ["Psychosoziale Medizin", ["psychosoziale medizin", "psychosomatik", "psychologie"]],
  ["Medical Humanities", ["medical humanities", "medizinische humanwissenschaften", "humanities"]],
  ["Sonstiges", ["sonstiges", "other"]]
];

export function normalizeAssessmentSubject(
  rawSubject: unknown,
  assessment: {
    lectureCode?: string;
    title?: string;
    block?: string;
    sourceSummary?: string;
    course?: unknown;
    lecture?: unknown;
    assessmentTitle?: unknown;
  }
): AssessmentSubject {
  const autumn = isThirdYearAutumn(assessment.block);
  const explicit = canonicalSubject(rawSubject, autumn);
  if (explicit) return explicit;

  const code = normalizeText(assessment.lectureCode || "");
  if (/^kvbs/.test(code)) return "Public Health / Epidemiologie";
  if (/^kvb/.test(code)) return "Biochemie";
  if (/^kvc/.test(code)) return "Chemie";
  if (/^kvp/.test(code)) return "Physik";

  const structuredMetadataSubject = canonicalSubject([
    assessment.course,
    assessment.lecture
  ].filter(Boolean).join(" "), autumn);
  if (structuredMetadataSubject && structuredMetadataSubject !== "Sonstiges") {
    return structuredMetadataSubject;
  }

  const metadata = normalizeText([
    assessment.assessmentTitle,
    assessment.title,
    assessment.sourceSummary
  ].filter(Boolean).join(" "));

  if (autumn) {
    const match = AUTUMN_SUBJECTS.find(([, aliases]) => containsAny(metadata, aliases));
    if (match) return match[0];
  }
  if (containsAny(metadata, ["histolog", "gewebedynamik", "gewebelehre"])) return "Histologie";
  if (containsAny(metadata, [
    "biochem", "oxidative phosphorylierung", "energiebereitstellung",
    "molekulargenetik", "zytogenetik", "epigenetik", "molekulardiagnostik"
  ])) return "Biochemie";
  if (containsAny(metadata, ["komplexverbindung", "redoxreaktion", "umweltchemie"])) return "Chemie";
  if (containsAny(metadata, ["physikalische aspekte", "biomechanik"])) return "Physik";
  if (containsAny(metadata, [
    "physiolog", "muskelfunktion", "skelettmuskel", "herzmuskel",
    "glatte muskulatur", "muskelmechanik", "motorik", "sensomotorik"
  ])) return "Physiologie";
  if (containsAny(metadata, [
    "anatom", "embryolog", "gametogen", "gastrulation", "somitogenese",
    "neurulation", "schlundbogen", "gliedmassen", "plazenta", "pranatal"
  ])) return "Embryologie";
  if (containsAny(metadata, [
    "psychosoz", "bio psycho sozial", "biopsychosoz", "psychotherapie",
    "resilienz", "coping", "stresserleben", "einsamkeit"
  ])) return "Psychosoziale Medizin";
  if (containsAny(metadata, [
    "public health", "epidemiolog", "planetary health", "umweltmedizin",
    "luftverschmutzung", "klimawandel", "lebensmittelsicherheit",
    "soziale determinante", "gesundheitsokonomie", "screening"
  ])) return "Public Health / Epidemiologie";
  if (containsAny(metadata, [
    "ethik", "wissenschaftstheorie", "medizingeschichte", "medikalisierung",
    "philosoph", "was ist eine krankheit", "medizinische evidenz"
  ])) return "Medical Humanities";

  const blockNumber = normalizedBlockId(assessment.block || "")?.match(/^block([5-9])$/)?.[1];
  if (blockNumber === "5") return "Medical Humanities";
  if (blockNumber === "6") return "Public Health / Epidemiologie";
  if (blockNumber === "7") return "Psychosoziale Medizin";
  if (blockNumber === "8") return "Physiologie";

  return "Sonstiges";
}

export function getAssessmentSubject(assessment: AssessmentCatalogItem): AssessmentSubject {
  return assessment.subject || normalizeAssessmentSubject(undefined, assessment);
}

export function assessmentMatchesLibraryBlock(
  assessment: { block: string; title?: string; lectureCode?: string },
  block: { title: string; canonicalBlockId?: string; matchTerms?: readonly string[] }
): boolean {
  const selectedId = block.canonicalBlockId || normalizedBlockId(block.title);
  if (selectedId) {
    const actualId = normalizedBlockId(assessment.block);
    return actualId === selectedId;
  }

  const actual = normalizeText(assessment.block);
  return actual === normalizeText(block.title)
    || (block.matchTerms || []).some((term) => {
      const normalized = normalizeText(term);
      return !!normalized && actual.includes(normalized);
    });
}

export function parseAssessmentSortKey(
  assessment: Pick<AssessmentCatalogItem, "id" | "lectureCode" | "title">
): AssessmentSortKey {
  const sources = [assessment.lectureCode, assessment.title, assessment.id];
  for (const source of sources) {
    const match = normalizeCode(source).match(/(?:^|[^A-Z0-9])(KVP|KVC|KVB|KV|SV|FP)\s*[-_. ]*0*(\d{1,4})/);
    if (!match) continue;
    return {
      group: match[1],
      number: Number(match[2]),
      title: assessment.title,
      recognized: true
    };
  }

  return {
    group: "",
    number: Number.POSITIVE_INFINITY,
    title: assessment.title,
    recognized: false
  };
}

// Keep the official order across disciplines, including the early FP lectures.
// A shared lecture occupies its first time slot.
const autumnCodes = [
  "PAT01", "PAT02", "MIK01", "PAT03", "PAT04", "PAT05", "PAT06", "PAT07", "PAT08", "HAE01",
  "RIM01", "MIK02", "MIK03", "PHA01", "MIK04", "MIK05", "PHA02", "PHA03", "PNA01", "PNA02",
  "PNA03", "PHA04", "RAD01", "RAD02", "PHA05", "PHA06", "RAO01", "PSM02", "RIM02", "RIM03",
  "PAT09", "PHA07", "PHA08", "PNA04", "PNA05", "PNA06", "PAT10", "PNA07", "RIM04", "MIK06",
  "MIK07", "SPM01", "RAD03", "LAB01", "LAB02", "PHA09", "PNA08", "PNA09", "HAE02", "KAR01",
  "KAR02", "PAT11", "HAE03", "PAT12", "ANG01", "PHA10", "KAR03", "ANG02", "KAR04", "KAR05",
  "PAT13", "KAR08", "PAT14", "PHA11", "PHA12", "KAR09", "KAR06", "KAR07", "KAR13", "KAR12",
  "KAR10", "KAR11", "PHA13", "KAR14", "KAR15", "KAR16", "KAR17", "PHA14", "SPM02", "KAR19",
  "KAR18", "INF01", "INF02", "HAE04", "HAE05", "HAE06", "HAE07", "PAT15", "PSM03", "PSM04",
  "NEP01", "RIM05", "LAB03", "INF03", "NEP03", "NEP04", "NEP05", "NEP06", "NEP02", "PAT16",
  "INF04", "NEP07", "NEP08", "NEP09", "PHA15", "PHA16", "PSM05", "NEP10", "PHA17", "NEP11",
  "SPM03", "SPM04", "SPM05", "SPM06", "SPM07", "SPM08", "SPM09", "SPM10", "PA1", "PA2",
  "PA3", "PA4", "IMM", "KLCH", "HAE2", "HAE3", "SPM",
];
export const autumnSeries = [...new Set(autumnCodes.map(code => code.replace(/\d+$/, "")))];
const autumnOrder = new Map(autumnCodes.map((code, index) => [code, index]));

function autumnRank(item: AssessmentCatalogItem) {
  const code = item.lectureCode.trim().toUpperCase().split(/[ +/–-]/)[0];
  return autumnOrder.get(code) ?? Number.MAX_SAFE_INTEGER;
}

export function compareAssessmentsByNumber(
  left: AssessmentCatalogItem,
  right: AssessmentCatalogItem
): number {
  const leftAutumn = isThirdYearAutumn(left.block);
  const rightAutumn = isThirdYearAutumn(right.block);
  if (leftAutumn !== rightAutumn) return leftAutumn ? 1 : -1;
  if (leftAutumn) {
    const difference = autumnRank(left) - autumnRank(right);
    if (difference) return difference;
  }
  const leftKey = parseAssessmentSortKey(left);
  const rightKey = parseAssessmentSortKey(right);

  if (leftKey.recognized !== rightKey.recognized) return leftKey.recognized ? -1 : 1;
  if (leftKey.recognized && rightKey.recognized) {
    const groupDifference = groupRank(leftKey.group) - groupRank(rightKey.group);
    if (groupDifference) return groupDifference;
    if (leftKey.number !== rightKey.number) return leftKey.number - rightKey.number;
  }

  return leftKey.title.localeCompare(rightKey.title, "de", {
    numeric: true,
    sensitivity: "base"
  }) || left.lectureCode.localeCompare(right.lectureCode, "de", {
    numeric: true,
    sensitivity: "base"
  });
}

type LibraryItem = AssessmentCatalogItem & { tags?: readonly string[] };

// Only exact subject labels on J3 autumn sets add a filter. Their primary
// subject, block and question IDs still determine progress and exam membership.
export function librarySubjectsForAssessment(item: LibraryItem): AssessmentSubject[] {
  const primary = getAssessmentSubject(item);
  if (!isThirdYearAutumn(item.block) || !item.tags?.length) return [primary];
  const additional = extendedSubjects.filter(
    name => name !== primary && name !== "Sonstiges" && item.tags?.includes(name)
  );
  return [primary, ...additional];
}

export function availableAssessmentSubjects(
  assessments: readonly LibraryItem[]
): AssessmentSubject[] {
  const available = new Set(assessments.flatMap(librarySubjectsForAssessment));
  return extendedSubjects.filter((subject) => available.has(subject));
}

function canonicalSubject(value: unknown, autumn: boolean): AssessmentSubject | null {
  const normalized = normalizeText(typeof value === "string" ? value : "");
  if (!normalized) return null;
  const subjects = autumn ? [...AUTUMN_SUBJECTS, ...SUBJECT_ALIASES] : SUBJECT_ALIASES;
  const exact = subjects.find(([, aliases]) => aliases.includes(normalized));
  if (exact) return exact[0];
  for (const [subject, aliases] of subjects) {
    if (aliases.some((alias) => normalized.includes(alias))) return subject;
  }
  return null;
}

function containsAny(value: string, needles: string[]): boolean {
  return needles.some((needle) => value.includes(needle));
}

function groupRank(group: string): number {
  const index = CODE_GROUP_ORDER.indexOf(group);
  return index === -1 ? CODE_GROUP_ORDER.length : index;
}

function normalizeCode(value: string): string {
  return String(value || "").trim().toUpperCase();
}

function normalizeText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
