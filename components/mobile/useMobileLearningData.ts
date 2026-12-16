"use client";

import { currentQuestionStats } from "@/lib/currentQuestionStats";
import { useEffect, useMemo, useState } from "react";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { loadAssessmentSummaries, previewAssessmentSummaries } from "@/lib/assessmentClient";
import {
  getAllProgress,
  PROGRESS_CHANGED_EVENT
} from "@/lib/progressStore";
import type {
  ActiveQuizSession,
  AssessmentProgress,
  AssessmentSummary
} from "@/lib/types";
import { useEkpSelfTest } from "../useEkpSelfTest";
import { matchesStudyProfile } from "@/lib/studyProgram";
import { useUserStudyContext } from "@/components/study/UserStudyProvider";

export type MobileLearningData = {
  owner: string;
  catalogsPending: boolean;
  ekpFailed: boolean;
  allAssessments: AssessmentSummary[];
  assessments: AssessmentSummary[];
  progress: Record<string, AssessmentProgress>;
  resume: ActiveQuizSession | null;
  otherResume: ActiveQuizSession | null;
  otherResumeAssessment: AssessmentSummary | null;
  loading: boolean;
  error: string;
  recentAssessment: AssessmentSummary | null;
  wrongTarget: AssessmentSummary | null;
  markedTarget: AssessmentSummary | null;
  wrongCount: number;
  markedCount: number;
  seenCount: number;
  totalQuestions: number;
};

export function useMobileLearningData({includeEkp, includeBase=true}:{
  includeEkp?:boolean; includeBase?:boolean;
} = {}): MobileLearningData {
  const { contentSettings: settings, settings:profile, hydrated } = useUserStudyContext();
  const ekp = useEkpSelfTest(includeEkp ?? profile.studyYear==="year4");
  const [base, setAssessments] = useState<AssessmentSummary[]>([]);
  const [progress, setProgress] = useState<Record<string, AssessmentProgress>>({});
  const [loading, setLoading] = useState(true);
  const [owner, setOwner] = useState("");
  const [catalogsPending, setCatalogsPending] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    function refreshProgress() {
      setOwner(getStoredSession()?.user.id || "");
      setProgress(getAllProgress());
    }
    refreshProgress();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refreshProgress);
    window.addEventListener(PROGRESS_CHANGED_EVENT, refreshProgress);
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refreshProgress);
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refreshProgress);
    };
  }, []);

  useEffect(() => {
    if (!includeBase) return;
    let active = true, fresh = false;
    setCatalogsPending(true);
    setError("");
    void previewAssessmentSummaries().then(local => {
      if (!active || fresh) return;
      const available = local.flatMap(item => item.assessment ? [item.assessment] : []);
      if (available.length) {
        setAssessments(available);
        setLoading(false);
      }
    });
    void loadAssessmentSummaries().then(loaded => {
      if (!active) return;
      fresh = true;
      setAssessments(loaded.flatMap(item => item.assessment ? [item.assessment] : []));
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : "Lerndaten konnten nicht geladen werden.");
    }).finally(() => { if (active) {setLoading(false); setCatalogsPending(false);} });

    return () => { active = false; };
  }, [includeBase]);

  const assessments = useMemo(()=>ekp.self ? [...base,ekp.self] : base,[base,ekp.self]);
  const visibleAssessments = useMemo(
    () => assessments.filter((assessment) => matchesStudyProfile(assessment, settings)),
    [assessments, settings]
  );
  const derived = useMemo(
    () => deriveLearningData(visibleAssessments, assessments, progress),
    [assessments, progress, visibleAssessments]
  );
  return { owner, catalogsPending:includeBase && catalogsPending, ekpFailed:ekp.failed,
    allAssessments: assessments, assessments: visibleAssessments, progress, loading: (includeBase && loading) || !hydrated || ekp.loading, error, ...derived };
}

function deriveLearningData(
  assessments: AssessmentSummary[],
  allAssessments: AssessmentSummary[],
  progress: Record<string, AssessmentProgress>
) {
  const assessmentById = new Map(assessments.map((assessment) => [assessment.id, assessment]));
  const allAssessmentById = new Map(allAssessments.map((assessment) => [assessment.id, assessment]));
  const recentProgress = Object.values(progress)
    .filter((item) => item.lastAttemptAt || item.activeSession)
    .sort((a, b) => activityTime(b) - activityTime(a));
  const sessions = recentProgress.map((item) => item.activeSession)
    .filter((session): session is ActiveQuizSession => !!session)
    .sort((a, b) => Date.parse(b.lastOpenedAt) - Date.parse(a.lastOpenedAt));
  const validResume = sessions.find(({ assessmentId }) => assessmentById.has(assessmentId)) ?? null;
  const otherResume = sessions.find(({ assessmentId }) => (
    !assessmentById.has(assessmentId) && allAssessmentById.has(assessmentId)
  )) ?? null;
  const lastInScope = recentProgress.find(({ assessmentId }) => assessmentById.has(assessmentId));
  const recentAssessment = (validResume && assessmentById.get(validResume.assessmentId))
    || (lastInScope && assessmentById.get(lastInScope.assessmentId))
    || assessments[0]
    || null;

  let wrongTarget: AssessmentSummary | null = null;
  let markedTarget: AssessmentSummary | null = null;
  let highestWrong = 0;
  let highestMarked = 0;
  let wrongCount = 0;
  let markedCount = 0;
  let seenCount = 0;
  let totalQuestions = 0;

  assessments.forEach((assessment) => {
    const stats = currentQuestionStats(assessment.questionIds, progress[assessment.id]);
    const assessmentWrong = stats.filter((stat) => stat.lastCorrect === false).length;
    const assessmentMarked = stats.filter((stat) => stat.markedForReview).length;
    wrongCount += assessmentWrong;
    markedCount += assessmentMarked;
    seenCount += stats.filter((stat) => stat.seen > 0).length;
    totalQuestions += assessment.questionCount;
    if (assessmentWrong > highestWrong) {
      highestWrong = assessmentWrong;
      wrongTarget = assessment;
    }
    if (assessmentMarked > highestMarked) {
      highestMarked = assessmentMarked;
      markedTarget = assessment;
    }
  });

  return {
    resume: validResume,
    otherResume,
    otherResumeAssessment: otherResume ? allAssessmentById.get(otherResume.assessmentId) || null : null,
    recentAssessment,
    wrongTarget,
    markedTarget,
    wrongCount,
    markedCount,
    seenCount,
    totalQuestions
  };
}

function activityTime(progress: AssessmentProgress): number {
  return Math.max(
    progress.lastAttemptAt ? new Date(progress.lastAttemptAt).getTime() : 0,
    progress.activeSession ? new Date(progress.activeSession.lastOpenedAt).getTime() : 0
  );
}
