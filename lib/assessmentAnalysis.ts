import { learningTag } from "./lectureSearch";
import { reviewState } from "./score";
import type {
  AnalysisPriority,
  Assessment,
  AssessmentAnalysis,
  AssessmentQuestion,
  QuizResultRow
} from "./types";

type TopicBucket = {
  label: string;
  errors: number;
  partial: number;
  total: number;
  questions: number[];
  objectives: Set<string>;
};

export function analyzeAssessmentResults(
  assessment: Assessment,
  rows: QuizResultRow[]
): AssessmentAnalysis {
  const incorrect = rows.filter((row) => reviewState(row) === "incorrect");
  const open = rows.filter((row) => reviewState(row) === "open");
  const partial = rows.filter((row) => reviewState(row) === "partial");
  const correct = rows.filter((row) => row.status === "correct");
  const topics = collectTopics(assessment, rows);
  const weaknesses = [...topics.values()]
    .filter((topic) => topic.errors > 0 || topic.partial > 0)
    .sort((a, b) => weightedErrors(b) - weightedErrors(a) || b.total - a.total)
    .filter((topic,index,all)=>index===all.findIndex(other=>other.questions.join()===topic.questions.join()))
    .slice(0, 6)
    .map((topic) => ({
      topic: topic.label,
      priority: priorityFor(topic),
      reason: topicReason(topic),
      recommendedAction: recommendationFor(topic),
      relatedQuestions: topic.questions,
      relatedLearningObjectives: [...topic.objectives]
    }));

  const strengths = [...topics.values()]
    .filter((topic) => topic.total >= 1 && topic.errors === 0 && topic.partial === 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 4)
    .map((topic) => `${topic.label}: ${topic.total} Frage${topic.total === 1 ? "" : "n"} richtig beantwortet.`);

  const errorPatterns = buildErrorPatterns(rows);
  const totalPoints = rows.reduce((sum, row) => sum + row.maxPoints, 0);
  const score = totalPoints
    ? Math.round(rows.reduce((sum, row) => sum + row.points, 0) / totalPoints * 100)
    : 0;

  return {
    summary: summaryText(score, correct.length, partial.length, incorrect.length, open.length),
    strengths: strengths.length ? strengths : ["Noch kein stabiler Stärkenbereich aus diesem Versuch ableitbar."],
    weaknesses,
    errorPatterns,
    nextStudySteps: buildNextSteps(weaknesses, errorPatterns, incorrect.length + partial.length + open.length)
  };
}

// Administrative tags are identifiers, not evidence of learning difficulties.
export function questionTopics(question:AssessmentQuestion,objective?:string) {
  const labels=new Map<string,string>();
  for (const raw of question.tags || []) {
    const text=raw.trim();
    if (!learningTag(text)||/^(?:ekp|selbsttests?|selbsttestfragen?|fragen?|typ-?a|[0-9]+)$/i.test(text)) continue;
    const key=normalizeTopic(text);
    if (!labels.has(key))labels.set(key,text);
  }
  if(!labels.size && objective && learningTag(objective))return [objective.trim()];
  return [...labels.values()];
}

export function questionsAction(numbers:number[]) {
  return numbers.length===1 ? "Frage "+numbers[0]+" ansehen" :
    numbers.length===2 ? "Beide Fragen ansehen" : numbers.length+" Fragen ansehen";
}

function collectTopics(assessment: Assessment, rows: QuizResultRow[]): Map<string, TopicBucket> {
  const objectives = new Map(
    (assessment.learningObjectives || []).map((objective) => [objective.id, objective.text])
  );
  const buckets = new Map<string, TopicBucket>();

  rows.forEach((row, index) => {
    if (reviewState(row) === "open") return;
    const labels=questionTopics(row.question,objectives.get(row.question.learningObjectiveId));
    labels.forEach((label) => {
      const key = normalizeTopic(label);
      const bucket = buckets.get(key) || {
        label,
        errors: 0,
        partial: 0,
        total: 0,
        questions: [],
        objectives: new Set<string>()
      };
      bucket.total += 1;
      if (row.status === "incorrect") bucket.errors += 1;
      if (row.status === "partial") bucket.partial += 1;
      if (row.status !== "correct") bucket.questions.push(index + 1);
      const objective = objectives.get(row.question.learningObjectiveId);
      if (objective) bucket.objectives.add(objective);
      buckets.set(key, bucket);
    });
  });

  return buckets;
}

function buildErrorPatterns(rows: QuizResultRow[]): AssessmentAnalysis["errorPatterns"] {
  const patterns: AssessmentAnalysis["errorPatterns"] = [];
  const kprimRows = rows
    .map((row, index) => ({ row, number: index + 1 }))
    .filter(({ row }) => row.question.type === "KPRIM" && reviewState(row)!=="open" && row.status !== "correct");
  const falsePositiveQuestions = kprimRows
    .filter(({ row }) => (row.falsePositives || 0) > 0)
    .map(({ number }) => number);
  const falseNegativeQuestions = kprimRows
    .filter(({ row }) => (row.falseNegatives || 0) > 0)
    .map(({ number }) => number);

  if (falsePositiveQuestions.length > 1) {
    patterns.push({
      pattern: "Bei K-prim wurden falsche Aussagen wiederholt als richtig bewertet.",
      exampleQuestionNumbers: falsePositiveQuestions,
      correctionStrategy: "Vergleiche deine Auswahl «richtig» mit der Lösung der einzelnen Aussagen."
    });
  }

  if (falseNegativeQuestions.length > 1) {
    patterns.push({
      pattern: "Bei K-prim wurden korrekte Aussagen als falsch verworfen.",
      exampleQuestionNumbers: falseNegativeQuestions,
      correctionStrategy: "Sieh dir die Aussagen an, die du als falsch markiert hast."
    });
  }

  const unanswered = rows
    .map((row, index) => ({ row, number: index + 1 }))
    .filter(({ row }) => reviewState(row) === "open")
    .map(({ number }) => number);
  if (unanswered.length) {
    patterns.push({
      pattern: "Einzelne Fragen oder Aussagen blieben unbeantwortet.",
      exampleQuestionNumbers: unanswered,
      correctionStrategy: "Prüfe die noch offenen Antworten."
    });
  }

  return patterns;
}

function weightedErrors(topic: TopicBucket): number {
  return topic.errors * 2 + topic.partial;
}

function priorityFor(topic: TopicBucket): AnalysisPriority {
  const weight = weightedErrors(topic);
  if (topic.errors >= 2 || weight >= 4) return "high";
  if (topic.errors >= 1 || topic.partial >= 2) return "medium";
  return "low";
}

function topicReason(topic: TopicBucket): string {
  if (!topic.errors) return topic.partial+" von "+topic.total+" teilrichtig";
  return topic.errors+" von "+topic.total+" falsch"+(topic.partial?", "+topic.partial+" teilrichtig":"");
}

function recommendationFor(topic: TopicBucket): string {
  return questionsAction(topic.questions);
}

function summaryText(score: number, correct: number, partial: number, incorrect: number, open: number): string {
  if (!partial && !incorrect && !open) return "Alle Fragen vollständig richtig beantwortet.";
  const parts = [`${correct} richtig`, partial && `${partial} teilrichtig`, incorrect && `${incorrect} falsch`,
    open && `${open} offen`];
  return `${score} % der Punkte erreicht. ${parts.filter(Boolean).join(", ")}.`;
}

function buildNextSteps(
  weaknesses: AssessmentAnalysis["weaknesses"],
  patterns: AssessmentAnalysis["errorPatterns"],
  openCount: number
): string[] {
  if (!openCount) {
    return ["Alle Fragen richtig."];
  }

  const steps = weaknesses.slice(0, 3).map((item) => item.topic+" · "+item.reason+" · "+item.recommendedAction);
  if (patterns[0]) steps.push(patterns[0].correctionStrategy);
  steps.push("Wiederhole die Fragen, bei denen noch Punkte fehlen.");
  return [...new Set(steps)].slice(0, 5);
}

function normalizeTopic(value: string): string {
  return value.trim().toLocaleLowerCase("de-CH");
}
