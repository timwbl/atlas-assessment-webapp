export type QuestionType = "A" | "KPRIM";

export type SourceReliability = "high" | "medium" | "low" | "insufficient_source";
export type QuestionDifficulty = "easy" | "medium" | "hard" | "very_hard";
export type BloomLevel =
  | "recall"
  | "understanding"
  | "application"
  | "mechanism"
  | "transfer"
  | "clinical_reasoning";
export type QuestionReviewStatus = "draft" | "needs_review" | "reviewed" | "verified";
export type FastQuizMode = "pulse" | "weakness" | "readiness";
export type QuestionConfidence = "sure" | "unsure" | "guess";
export type QuestionMistakeType =
  | "knowledge_gap"
  | "conceptual_error"
  | "misread"
  | "too_slow";
export type BlockReadinessStatus = "ready" | "almost_ready" | "risk_zone" | "not_ready";
export type AssessmentSubject =
  | "Embryologie"
  | "Histologie"
  | "Physiologie"
  | "Pathologie"
  | "Pathophysiologie"
  | "Pharmakologie"
  | "Klinische Epidemiologie"
  | "Mikrobiologie"
  | "Immunologie"
  | "Hämatologie"
  | "Radiologie"
  | "Radioonkologie"
  | "Labormedizin"
  | "Kardiologie"
  | "Angiologie"
  | "Nephrologie"
  | "Pneumologie"
  | "Infektiologie"
  | "Biochemie"
  | "Chemie"
  | "Physik"
  | "Public Health / Epidemiologie"
  | "Psychosoziale Medizin"
  | "Medical Humanities"
  | "Sonstiges";

export type StructuredQuestionExplanation = {
  needsReview?: boolean;
  sourceNote?: string;
  reviewNote?: string;
  references?: { title: string; url: string }[];
  coreIdea: string;
  correctReasoning: string;
  wrongAnswerExplanations: Record<string, string>;
  commonTrap?: string;
  highYield?: string;
};

export type LearningObjective = {
  id: string;
  text: string;
};

export type QuestionOption = {
  id: string;
  text: string;
  correct: boolean;
  originalId?: string;
  sessionOptionId?: string;
  displayId?: string;
};

export type AssessmentQuestionImage = {
  src: string;
  alt: string;
  caption?: string;
};

export type AssessmentQuestion = {
  sourceVersion?: string;
  contentVersion?: string;
  shuffleOptions?: boolean;
  id: string;
  type: QuestionType;
  difficulty: number;
  learningObjectiveId: string;
  stem: string;
  images?: AssessmentQuestionImage[];
  options: QuestionOption[];
  explanation: string;
  trap: string;
  tags: string[];
  sourceReliability: SourceReliability;
  difficultyLevel?: QuestionDifficulty;
  bloomLevel?: BloomLevel;
  concepts?: string[];
  questionGoal?: string;
  commonConfusions?: string[];
  structuredExplanation?: StructuredQuestionExplanation;
  qualityFlags?: string[];
  reviewedQualityFlags?: string[];
  reviewStatus?: QuestionReviewStatus;
  blockId?: string;
  lectureId?: string;
  learningObjectiveIds?: string[];
  conceptualDepth?: number;
  discriminationScore?: number;
  isHighYield?: boolean;
  sourceAssessmentId?: string;
  sourceQuestionId?: string;
};

// Optional in the current catalogue. Published sets may carry these defaults.
// They affect the next regular round only. A saved order always wins.
export type QuizDefaults = {
  mode: string;
  order: string;
  limit: number;
  feedback: string;
  shuffle: boolean;
};

export type ContentVersions = {
  contentVersion?: string;
  sourceVersions?: Record<string,string>;
};

export type PsychologyPlacement = {
  blockId: string;
  blockTitle: string;
  blockOrder: number;
  term?: string;
  areaId: string;
  areaTitle: string;
  areaName?: string;
  areaOrder: number;
  lectureId: string;
  lectureOrder: number;
};

export type Assessment = {
  psychology?: PsychologyPlacement;
  contentVersion?: string;
  quiz?: QuizDefaults;
  id: string;
  lectureCode: string;
  title: string;
  block: string;
  subject?: AssessmentSubject;
  sourceSummary: string;
  sourceCitation?: string;
  scopeNote?: string;
  learningObjectives: LearningObjective[];
  questions: AssessmentQuestion[];
  active?: boolean;
};

export type AssessmentSummary = {
  psychology?: PsychologyPlacement;
  contentVersion?: string;
  id: string;
  lectureCode: string;
  title: string;
  block: string;
  subject?: AssessmentSubject;
  sourceSummary: string;
  questionCount: number;
  questionIds: string[];
  reviewQuestionIds?: string[];
  tags: string[];
  active?: boolean;
};

export type ValidationResult<T> = {
  ok: true;
  value: T;
  warnings: string[];
} | {
  ok: false;
  errors: string[];
};

export type UserAnswer = {
  selected?: string;
  kprim?: Record<string, boolean>;
};

export type QuizMode = "training" | "exam" | "review";
export type QuickTrainingType = "wrong" | "marked" | "random" | "adaptive" | "unseen" | "weak" | "single" | "";
export type AnswerStatus = "correct" | "partial" | "incorrect";
export type AnalysisPriority = "high" | "medium" | "low";

export type StoredQuestionResult = {
  contentVersion?: string;
  sourceAssessmentId?: string;
  sourceQuestionId?: string;
  confidence?: QuestionConfidence;
  questionId: string;
  answer: UserAnswer;
  optionOrder: string[];
  status: AnswerStatus;
  points: number;
  maxPoints: number;
  correctStatements?: number;
  totalStatements?: number;
};

export type AnalysisWeakness = {
  topic: string;
  priority: AnalysisPriority;
  reason: string;
  recommendedAction: string;
  relatedQuestions: number[];
  relatedLearningObjectives: string[];
};

export type AnalysisErrorPattern = {
  pattern: string;
  exampleQuestionNumbers: number[];
  correctionStrategy: string;
};

export type AssessmentAnalysis = {
  summary: string;
  strengths: string[];
  weaknesses: AnalysisWeakness[];
  errorPatterns: AnalysisErrorPattern[];
  nextStudySteps: string[];
};

export type QuestionStat = {
  seen: number;
  correct: number;
  wrong: number;
  lastCorrect: boolean | null;
  firstCorrect?: boolean;
  spacedCorrect?: number;
  nextReviewAt?: string;
  lastCreditAt?: string;
  markedForReview: boolean;
  reviewUpdatedAt?: string;
  priority: "normal" | "high";
  lastAnsweredAt?: string;
  avgTimeSeconds?: number;
  confidence?: QuestionConfidence;
  mistakeType?: QuestionMistakeType;
};

export type QuizAttempt = ContentVersions & {
  id: string;
  assessmentId: string;
  mode: QuizMode;
  score: number;
  correct: number;
  partial?: number;
  incorrect?: number;
  open?: number;
  points?: number;
  maxPoints?: number;
  total: number;
  startedAt: string;
  completedAt: string;
  answers: Record<string, UserAnswer>;
  wrongQuestionIds: string[];
  questionResults?: StoredQuestionResult[];
  analysis?: AssessmentAnalysis;
  fastQuizMode?: FastQuizMode;
  blockId?: string;
  readinessResult?: BlockReadinessResult;
  questionTelemetry?: Record<string, FastQuizQuestionTelemetry>;
};

export type FastQuizQuestionTelemetry = {
  sourceAssessmentId: string;
  sourceQuestionId: string;
  learningObjectiveIds: string[];
  timeSeconds: number;
  confidence?: QuestionConfidence;
  mistakeType?: QuestionMistakeType;
};

export type BlockReadinessResult = {
  userId?: string;
  blockId: string;
  mode: FastQuizMode;
  quizResultId: string;
  readinessScore: number;
  status: BlockReadinessStatus;
  assessmentPerformance: number | null;
  fastQuizPerformance: number;
  learningObjectiveCoverage: number;
  stabilityScore: number;
  testedLearningObjectiveIds: string[];
  weakLearningObjectiveIds: string[];
  strongLearningObjectiveIds: string[];
  learningObjectiveLabels: Record<string, string>;
  recommendedNextMode: FastQuizMode;
  recommendedAssessmentId?: string;
  createdAt: string;
};

export type QuestionVisit = Pick<StoredQuestionResult, "answer" | "status" | "points" | "correctStatements" | "confidence"> & {
  attemptId: string;
  completedAt: string;
};
export type QuestionHistory = Record<string, QuestionVisit[]>;

export type RecentResponse = {
  questionId: string;
  attemptId: string;
  completedAt: string;
  correct: boolean;
};

export type AssessmentProgress = {
  recentResponses?: RecentResponse[];
  questionHistory?: QuestionHistory;
  assessmentId: string;
  attempts: QuizAttempt[];
  questionStats: Record<string, QuestionStat>;
  bestScore: number;
  lastScore: number | null;
  lastAttemptAt?: string;
  errorTags: Record<string, number>;
  activeSession?: ActiveQuizSession;
  activeSessionClearedAt?: string;
};

export type ActiveQuizSession = ContentVersions & {
  feedback?: string;
  roundId?: string;
  assessmentId: string;
  blockId: string;
  lectureId?: string;
  currentQuestionIndex: number;
  answers: Record<string, UserAnswer>;
  questionOrder: string[];
  optionOrder: Record<string, string[]>;
  revealedQuestionIds: string[];
  excludedOptions?: Record<string, string[]>;
  startedAt: string;
  lastOpenedAt: string;
  mode: QuizMode;
  quickType?: QuickTrainingType;
  randomLimit?: number;
  fastQuizMode?: FastQuizMode;
  questionTimings?: Record<string, number>;
  confidenceByQuestion?: Record<string, QuestionConfidence>;
  device?: "mobile" | "desktop";
};

export type LoadedAssessment = {
  file: string;
  assessment: Assessment | null;
  errors: string[];
  warnings: string[];
};

export type LoadedAssessmentSummary = {
  file: string;
  assessment: AssessmentSummary | null;
  errors: string[];
  warnings: string[];
};

export type QuizResultRow = {
  question: AssessmentQuestion;
  answer: UserAnswer;
  correct: boolean;
  status: AnswerStatus;
  points: number;
  maxPoints: number;
  correctStatements?: number;
  totalStatements?: number;
  falsePositives?: number;
  falseNegatives?: number;
};
