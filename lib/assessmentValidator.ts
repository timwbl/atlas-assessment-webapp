import { psychologyPlacement } from "./psychologyCatalog";
import type {
  Assessment,
  AssessmentQuestion,
  AssessmentQuestionImage,
  BloomLevel,
  QuestionDifficulty,
  QuestionOption,
  QuestionReviewStatus,
  StructuredQuestionExplanation,
  ValidationResult
} from "./types";
import { isQuestionImageSource } from "./questionImages";
import { validateKPrimQuestion } from "./questionQuality";
import { normalizeAssessmentSubject } from "./assessmentCatalog";

const reliabilityValues = new Set(["high", "medium", "low", "insufficient_source"]);
const questionTypes = new Set(["A", "KPRIM"]);
const difficultyLevels = new Set<QuestionDifficulty>(["easy", "medium", "hard", "very_hard"]);
const bloomLevels = new Set<BloomLevel>([
  "recall",
  "understanding",
  "application",
  "mechanism",
  "transfer",
  "clinical_reasoning"
]);
const reviewStatuses = new Set<QuestionReviewStatus>(["draft", "needs_review", "reviewed", "verified"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map(String).map((item) => item.trim()).filter(Boolean);
}

export function normalizeStructuredExplanation(value: unknown): StructuredQuestionExplanation | undefined {
  if (!isRecord(value)) return undefined;
  const wrongAnswerExplanations = isRecord(value.wrongAnswerExplanations)
    ? Object.fromEntries(Object.entries(value.wrongAnswerExplanations)
      .map(([key, explanation]) => [key, stringValue(explanation)])
      .filter(([, explanation]) => explanation))
    : {};
  const references = Array.isArray(value.references) ? value.references.flatMap((item) => {
    if (!isRecord(item)) return [];
    const title = stringValue(item.title);
    const url = stringValue(item.url);
    if (!title || !url.startsWith("https://")) return [];
    try { new URL(url); } catch { return []; }
    return [{ title, url }];
  }) : [];
  const coreIdea = stringValue(value.coreIdea);
  const correctReasoning = stringValue(value.correctReasoning);
  const commonTrap = stringValue(value.commonTrap);
  const highYield = stringValue(value.highYield);
  if (!coreIdea && !correctReasoning && !Object.keys(wrongAnswerExplanations).length && !commonTrap && !highYield) {
    return undefined;
  }
  return {
    coreIdea,
    correctReasoning,
    wrongAnswerExplanations,
    ...(stringValue(value.sourceNote) ? { sourceNote:stringValue(value.sourceNote) } : {}),
    ...(value.needsReview===true?{needsReview:true}:{}),
    ...(stringValue(value.reviewNote) ? { reviewNote:stringValue(value.reviewNote) } : {}),
    ...(references.length ? { references } : {}),
    ...(commonTrap ? { commonTrap } : {}),
    ...(highYield ? { highYield } : {})
  };
}

function validateOptions(question: AssessmentQuestion, path: string): string[] {
  const errors: string[] = [];

  if (!Array.isArray(question.options)) {
    return [`${path}: options fehlt.`];
  }

  if (question.type === "KPRIM" && question.options.length !== 4) {
    errors.push(`${path}: KPRIM braucht genau 4 Aussagen.`);
  }

  if (question.type === "A" && question.options.filter((option) => option.correct).length !== 1) {
    errors.push(`${path}: Typ A braucht genau eine korrekte Antwort.`);
  }

  // A K-prim key may contain four false judgments. Preserve the source and report the distribution.
  if (question.options.length < 2 || new Set(question.options.map(o=>o.id)).size!==question.options.length) {
    errors.push(`${path}: unvollständige oder doppelte Options-IDs.`);
  }

  question.options.forEach((option, optionIndex) => {
    if (!option.id || !option.text) {
      errors.push(`${path}.options[${optionIndex}]: id und text sind Pflicht.`);
    }
    if (typeof option.correct !== "boolean") {
      errors.push(`${path}.options[${optionIndex}]: correct muss boolean sein.`);
    }
  });

  return errors;
}

function normalizeQuestionImages(value: unknown, path: string, errors: string[]): AssessmentQuestionImage[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push(`${path}: Bilder müssen als Liste angegeben werden.`);
    return [];
  }

  return value.flatMap((item, index) => {
    const image = isRecord(item) ? item : {};
    const src = stringValue(image.src);
    const alt = stringValue(image.alt);
    const caption = stringValue(image.caption);
    const entry = `${path}[${index}]`;
    if (!isQuestionImageSource(src)) errors.push(`${entry}: Eine gültige Bildadresse oder eingebettete Bilddatei ist nötig.`);
    if (!alt) errors.push(`${entry}: Bildbeschreibung fehlt.`);
    return src && alt ? [{ src, alt, ...(caption ? { caption } : {}) }] : [];
  });
}

function normalizeQuestion(raw: unknown, index: number, errors: string[]): AssessmentQuestion | null {
  if (!isRecord(raw)) {errors.push("questions["+index+"]: Kein Frageobjekt.");return null;}

  if (raw.contentVersion && (!Array.isArray(raw.options) || raw.options.some(o=>!isRecord(o) || !stringValue(o.id)))) {
    errors.push(`questions[${index}]: Der Antwortschlüssel der gespeicherten Fassung ist unvollständig.`);
  }
  if (Array.isArray(raw.options)) raw.options.forEach((o,i)=>{
    if (!isRecord(o) || typeof o.correct !== "boolean") errors.push(`questions[${index}].options[${i}]: Wahrheitswert fehlt oder ist ungültig.`);
  });
  const legacyOptions = isRecord(raw.options)
    ? raw.options
    : isRecord(raw.statements)
      ? raw.statements
      : null;
  const legacyCorrect = isRecord(raw.correct) ? raw.correct : null;
  const legacyCorrectId = stringValue(raw.correct).toUpperCase();
  const options = Array.isArray(raw.options)
    ? raw.options.map((option, optionIndex): QuestionOption => {
      const record = isRecord(option) ? option : {};
      return {
        id: stringValue(record.id) || String.fromCharCode(65 + optionIndex),
        text: stringValue(record.text),
        correct: Boolean(record.correct)
      };
    })
    : legacyOptions
      ? Object.entries(legacyOptions).map(([id, text]): QuestionOption => ({
        id,
        text: stringValue(text),
        correct: legacyCorrect
          ? Boolean(legacyCorrect[id])
          : id.toUpperCase() === legacyCorrectId
      }))
    : [];

  const images = normalizeQuestionImages(raw.images, `questions[${index}].images`, errors);
  const rawType = stringValue(raw.type).toUpperCase();
  if(rawType&&!questionTypes.has(rawType))errors.push("questions["+index+"]: Unbekannter Fragetyp "+rawType+".");
  if(legacyCorrect&&legacyOptions&&Object.keys(legacyOptions).some(id=>typeof legacyCorrect[id]!=="boolean"))errors.push("questions["+index+"]: Wahrheitswert im Schlüssel fehlt.");
  if(isRecord(raw.structuredExplanation)&&Array.isArray(raw.structuredExplanation.references)){
    for(const ref of raw.structuredExplanation.references)if(!isRecord(ref)||!stringValue(ref.title)||!stringValue(ref.url).startsWith("https://")||!URL.canParse(stringValue(ref.url)))errors.push("questions["+index+"]: Fachquelle oder HTTPS-Adresse ungültig.");
  }
  const difficultyLevel = stringValue(raw.difficultyLevel) as QuestionDifficulty;
  const bloomLevel = stringValue(raw.bloomLevel) as BloomLevel;
  const reviewStatus = stringValue(raw.reviewStatus) as QuestionReviewStatus;

  return {
    ...(typeof raw.contentVersion==="string"?{contentVersion:raw.contentVersion}:{}),
    ...(typeof raw.sourceVersion==="string"?{sourceVersion:raw.sourceVersion}:{}),
    ...(typeof raw.shuffleOptions==="boolean"?{shuffleOptions:raw.shuffleOptions}:{}),
    id: stringValue(raw.id) || `q${index + 1}`,
    type: questionTypes.has(rawType) ? rawType as AssessmentQuestion["type"] : "A",
    difficulty: Math.max(1, Math.min(5, Number(raw.difficulty) || 1)),
    learningObjectiveId: stringValue(raw.learningObjectiveId),
    stem: stringValue(raw.stem) || stringValue(raw.question),
    ...(images.length ? { images } : {}),
    options,
    explanation: stringValue(raw.explanation),
    trap: stringValue(raw.trap),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).map((tag) => tag.trim()).filter(Boolean) : [],
    sourceReliability: reliabilityValues.has(stringValue(raw.sourceReliability))
      ? stringValue(raw.sourceReliability) as AssessmentQuestion["sourceReliability"]
      : "medium",
    ...(difficultyLevels.has(difficultyLevel) ? { difficultyLevel } : {}),
    ...(bloomLevels.has(bloomLevel) ? { bloomLevel } : {}),
    ...(stringArray(raw.concepts) ? { concepts: stringArray(raw.concepts) } : {}),
    ...(stringValue(raw.questionGoal) ? { questionGoal: stringValue(raw.questionGoal) } : {}),
    ...(stringArray(raw.commonConfusions) ? { commonConfusions: stringArray(raw.commonConfusions) } : {}),
    ...(normalizeStructuredExplanation(raw.structuredExplanation || (isRecord(raw.explanation) ? raw.explanation : undefined))
      ? { structuredExplanation: normalizeStructuredExplanation(raw.structuredExplanation || raw.explanation) }
      : {}),
    ...(stringArray(raw.qualityFlags) ? { qualityFlags: stringArray(raw.qualityFlags) } : {}),
    ...(stringArray(raw.reviewedQualityFlags) ? { reviewedQualityFlags: stringArray(raw.reviewedQualityFlags) } : {}),
    ...(reviewStatuses.has(reviewStatus) ? { reviewStatus } : {}),
    ...(stringValue(raw.blockId) ? { blockId: stringValue(raw.blockId) } : {}),
    ...(stringValue(raw.lectureId) ? { lectureId: stringValue(raw.lectureId) } : {}),
    ...(stringArray(raw.learningObjectiveIds) ? { learningObjectiveIds: stringArray(raw.learningObjectiveIds) } : {}),
    ...(Number.isFinite(Number(raw.conceptualDepth))
      ? { conceptualDepth: Math.max(1, Math.min(5, Number(raw.conceptualDepth))) }
      : {}),
    ...(Number.isFinite(Number(raw.discriminationScore))
      ? { discriminationScore: Math.max(0, Math.min(1, Number(raw.discriminationScore))) }
      : {}),
    ...(typeof raw.isHighYield === "boolean" ? { isHighYield: raw.isHighYield } : {}),
    ...(stringValue(raw.sourceAssessmentId) ? { sourceAssessmentId: stringValue(raw.sourceAssessmentId) } : {}),
    ...(stringValue(raw.sourceQuestionId) ? { sourceQuestionId: stringValue(raw.sourceQuestionId) } : {})
  };
}

export function validateAssessment(raw: unknown): ValidationResult<Assessment> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(raw)) {
    return { ok: false, errors: ["JSON ist kein Assessment-Objekt."] };
  }

  const questions = Array.isArray(raw.questions)
    ? raw.questions.map((question, index) => normalizeQuestion(question, index, errors)).filter(Boolean) as AssessmentQuestion[]
    : [];

  const legacyTitle = stringValue(raw.assessment_title);
  const lectureCode = stringValue(raw.lectureCode) || extractLectureCode(legacyTitle);
  const title = stringValue(raw.title) || stripLectureCode(legacyTitle, lectureCode);
  const block = stringValue(raw.block);
  const placement = psychologyPlacement(raw.psychology);
  if (raw.psychology !== undefined && (!placement || block !== "Psychologie")) {
    errors.push("Die Hierarchie der Psychologie-Übung ist ungültig.");
  }
  const assessment: Assessment = {
    ...(placement ? { psychology: placement } : {}),
    ...(typeof raw.contentVersion==="string"?{contentVersion:raw.contentVersion}:{}),
    ...(isRecord(raw.quiz)?{quiz:raw.quiz as Assessment["quiz"]}:{}),
    id: stringValue(raw.id) || legacyAssessmentId(block, lectureCode, title),
    lectureCode,
    title,
    block: stringValue(raw.block),
    ...(block === "Psychologie" ? {} : {subject: normalizeAssessmentSubject(
      raw.subject || raw.fach,
      {
        lectureCode,
        title,
        block,
        sourceSummary: stringValue(raw.sourceSummary) || stringValue(raw.source),
        course: raw.course,
        lecture: raw.lecture,
        assessmentTitle: raw.assessment_title
      }
    )}),
    sourceSummary: stringValue(raw.sourceSummary) || stringValue(raw.course) || stringValue(raw.source),
    ...(stringValue(raw.sourceCitation) ? {sourceCitation:stringValue(raw.sourceCitation)} : {}),
    ...(stringValue(raw.scopeNote) ? {scopeNote:stringValue(raw.scopeNote)} : {}),
    learningObjectives: Array.isArray(raw.learningObjectives)
      ? raw.learningObjectives.map((objective, index) => {
        const record = isRecord(objective) ? objective : {};
        return {
          id: stringValue(record.id) || `lo${index + 1}`,
          text: stringValue(record.text)
        };
      }).filter((objective) => objective.text)
      : [],
    questions,
    active: raw.active !== false
  };

  ["id", "lectureCode", "title", "block"].forEach((field) => {
    if (!assessment[field as keyof Assessment]) {
      errors.push(`${field} fehlt.`);
    }
  });

  if (!questions.length) {
    errors.push("questions fehlt oder ist leer.");
  }

  questions.forEach((question, index) => {
    const path = `questions[${index}]`;
    if (!question.id) errors.push(`${path}: id fehlt.`);
    if (!question.stem) errors.push(`${path}: stem fehlt.`);
    if (!questionTypes.has(question.type)) errors.push(`${path}: type muss A oder KPRIM sein.`);
    errors.push(...validateOptions(question, path));
    if (!question.learningObjectiveId) warnings.push(`${path}: learningObjectiveId fehlt.`);
    validateKPrimQuestion(question).forEach((flag) => {
      if (flag === "all_true_kprim") warnings.push(`${path}: K-Prim enthält 4 richtige Aussagen und braucht Review.`);
      if (flag === "all_false_kprim") warnings.push(`${path}: K-Prim enthält 4 falsche Aussagen und braucht Review.`);
    });
  });

  const ids = new Set<string>();
  questions.forEach((question) => {
    if (ids.has(question.id)) {
      errors.push(`Doppelte Frage-ID: ${question.id}.`);
    }
    ids.add(question.id);
  });

  return errors.length ? { ok: false, errors } : { ok: true, value: assessment, warnings };
}

function extractLectureCode(value: string): string {
  return value.match(/\b(KVP|KVC|KVB|KV|SV|FP)\s*0*\d+(?:\s*\/\s*\d+)?\b/i)?.[0]
    ?.replace(/\s+/g, "")
    .toUpperCase() || "";
}

function stripLectureCode(value: string, lectureCode: string): string {
  if (!value) return "";
  if (!lectureCode) return value;
  return value.replace(new RegExp(`^${escapeRegExp(lectureCode)}\\s*[-–—:]?\\s*`, "i"), "").trim() || value;
}

function legacyAssessmentId(block: string, lectureCode: string, title: string): string {
  const slug = [block, lectureCode, title]
    .filter(Boolean)
    .join("_")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug ? `assessment_${slug}_v1` : "";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function collectAssessmentTags(assessment: Assessment): string[] {
  return [...new Set(assessment.questions.flatMap((question) => question.tags))]
    .sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base" }));
}

// Publication gate. Legacy imports may still be read for comparison and past results.
export function explanationErrors(assessment: Assessment): string[] {
  return assessment.questions.flatMap(q => {
    const reason = q.structuredExplanation;
    const missing = q.options.filter(o => (q.type === "KPRIM" || !o.correct)
      && !reason?.wrongAnswerExplanations[o.id]?.trim());
    const errors: string[] = [];
    if (!reason?.correctReasoning?.trim() || !reason.coreIdea?.trim()) errors.push("Kernbegründung fehlt");
    if (!reason?.references?.length) errors.push("Fachquelle fehlt");
    if (missing.length) errors.push("Einzelbegründung fehlt für "+missing.map(o=>o.id).join(", "));
    if (q.options.length < 2 || new Set(q.options.map(o=>o.id)).size !== q.options.length)
      errors.push("Antwortoptionen sind unvollständig oder doppelt");
    return errors.length ? [q.id+" · "+errors.join(" · ")] : [];
  });
}
