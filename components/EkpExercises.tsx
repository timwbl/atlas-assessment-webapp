"use client";

import { Pending } from "@/components/ui/Pending";
import { currentPlan } from "@/lib/plusClient";
import { EKP_CATALOG } from "@/lib/ekpAltfragen";
import type { AssessmentProgress } from "@/lib/types";
import { AssessmentCard } from "./AssessmentCard";
import { ExerciseExamTraining } from "./ExerciseExamTraining";
import { ExerciseCatalogSection } from "./ExerciseTerm";
import { useEkpSelfTest } from "./useEkpSelfTest";

export function EkpExercises({progress, mobile=false}:{progress:Record<string,AssessmentProgress>; mobile?:boolean}) {
  const {self,loading,retry}=useEkpSelfTest(true);
  if (loading) return <Pending shape="list" layout="feature" label="Selbsttestfragen laden"/>;
  if (!self) return <div role="alert">Die Selbsttestfragen sind gerade nicht verfügbar.{" "}
    <button type="button" className="learn-link" onClick={retry}>Erneut versuchen</button>
  </div>;

  const card = <AssessmentCard assessment={self} progress={progress[self.id]}/>;
  return <>
    {currentPlan().mode!=="free" &&
      <ExerciseExamTraining semester={EKP_CATALOG.title} exam={null} catalogs={[self]} progress={progress}/>}
    {mobile ? (
      <section className="mobile-assessment-list" aria-label="Übungskatalog">
        <p className="mobile-exercise-count" role="status">1 Übung</p>
        <div className="catalog-card-grid">{card}</div>
      </section>
    ) : (
      <ExerciseCatalogSection semester={EKP_CATALOG.title} title="Übung öffnen" count="1 Übung">
        {card}
      </ExerciseCatalogSection>
    )}
  </>;
}
