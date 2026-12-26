"use client";

import { currentQuestionStats } from "@/lib/currentQuestionStats";
import { useEffect, useMemo, useState } from "react";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { isStale, loadAssessmentSummaries, previewAssessmentSummaries } from "@/lib/assessmentClient";
import {
  getProgressSnapshot,
  PROGRESS_CHANGED_EVENT
} from "@/lib/progressStore";
import type {
  ActiveQuizSession,
  AssessmentProgress,
  AssessmentSummary
} from "@/lib/types";
import { useEkpSelfTest } from "../useEkpSelfTest";
import { practiceCatalogId, matchesStudyProfile } from "@/lib/studyProgram";
import { useUserStudyContext } from "@/components/study/UserStudyProvider";

export type MobileLearningData = {
  owner: string;
  catalogsPending: boolean;
  retry: () => void;
  stale: boolean;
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

type Options = {includeEkp?:boolean; includeBase?:boolean; semester?:string; publicList?:boolean};
type Catalog = {key:string; base:AssessmentSummary[]; pending?:boolean; stale?:boolean; error?:string};
const empty:AssessmentSummary[]=[];

export function useLearningSources({includeEkp, includeBase=true, semester="", publicList=false}:Options = {}) {
  const { settings:profile, hydrated } = useUserStudyContext();
  const ekp = useEkpSelfTest(includeEkp ?? profile.studyYear==="year4");
  const [catalog, setCatalog] = useState<Catalog>();
  const [progress, setProgress] = useState(getProgressSnapshot);
  const [owner, setOwner] = useState(()=>getStoredSession()?.user.id || "");
  const [request, setRequest] = useState(0);
  const key = JSON.stringify([semester, request]);
  // A previous response must never populate a different term, even during
  // the render before effects run. In particular, don't save that score.
  const current = includeBase && catalog?.key===key ? catalog : undefined;
  const base = current?.base ?? empty;

  useEffect(() => {
    function refreshProgress() {
      setOwner(getStoredSession()?.user.id || "");
      setProgress(getProgressSnapshot());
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
    if (!includeBase) { setCatalog(undefined); return; }
    setCatalog(previous => previous?.key === key ? previous : undefined);
    let active = true, fresh = false;
    void previewAssessmentSummaries(semester).then(local => {
      if (!active || fresh) return;
      const available = local.flatMap(item => item.assessment ? [item.assessment] : []);
      if (available.length) setCatalog({key,base:available,pending:true});
    });
    void loadAssessmentSummaries(semester).then(loaded => {
      if (!active) return;
      fresh = true;
      setCatalog({key,stale:isStale(loaded),base:loaded.flatMap(item=>item.assessment ? [item.assessment] : [])});
    }).catch(cause => {
      fresh = true;
      if (active) setCatalog({key,base:empty,error:cause instanceof Error ? cause.message : "Lerndaten konnten nicht geladen werden."});
    });
    return () => { active = false; };
  }, [includeBase,semester,key]);

  const allAssessments = useMemo(()=>ekp.self ? [...base,ekp.self] : base,[base,ekp.self]);
  // A library with a resolved public semester is already usable while the
  // remote profile loads. Personal recommendations wait for that profile.
  const needsProfile = !publicList || !semester || !includeBase || !!includeEkp;
  return { owner, stale:!!current?.stale, catalogsPending:includeBase && (!current || !!current.pending), ekpFailed:ekp.failed,
    allAssessments, progress, loading: (includeBase && !current) || (needsProfile && !hydrated) || ekp.loading, error: current?.error || "",
    retry:()=>{if (ekp.failed) ekp.retry(); if (current?.error || current?.stale) setRequest(n=>n+1);} };
}

export function useProfileLearningData() {
  const {contentSettings, hydrated} = useUserStudyContext();
  const semester = practiceCatalogId(contentSettings.semester, contentSettings.studyYear);
  return useMobileLearningData({semester, includeBase:!!semester || hydrated});
}

export function useMobileLearningData(options:Options = {}): MobileLearningData {
  const {contentSettings: settings} = useUserStudyContext();
  const sources = useLearningSources(options);
  const {allAssessments, progress} = sources;
  const assessments = useMemo(
    () => allAssessments.filter((assessment) => matchesStudyProfile(assessment, settings)),
    [allAssessments, settings]
  );
  const derived = useMemo(
    () => deriveLearningData(assessments, allAssessments, progress),
    [allAssessments, progress, assessments]
  );
  return { ...sources, assessments, ...derived };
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
