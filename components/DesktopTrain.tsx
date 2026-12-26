"use client";

import { useProfileLearningData } from "./mobile/useMobileLearningData";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { NextRound, StudyList, useStudyActions } from "./LearningActions";
import { ExerciseExamTraining } from "./ExerciseExamTraining";
import { exerciseExamFilter } from "@/lib/practicePool";
import styles from "./LearningActions.module.css";

export function DesktopTrain() {
  const data=useProfileLearningData();
  const actions=useStudyActions(data);
  const {settings}=useUserStudyContext();
  const semester=actions.semester || (settings.studyYear==="year4"?"EKP":null);
  return <main className={"shell "+styles.page} id="top">
    <h1 className="study-page-title">Training</h1>
    <NextRound actions={actions} data={data} training/>
    {!data.loading&&!data.error&&<>
      <StudyList data={data} actions={actions}/>
      {semester&&<ExerciseExamTraining semester={semester} exam={exerciseExamFilter(semester,settings)} catalogs={data.assessments} progress={data.progress}/>}
    </>}
  </main>;
}
