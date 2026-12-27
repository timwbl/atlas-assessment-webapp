"use client";

import Link from "next/link";
import { currentPlan } from "@/lib/plusClient";
import { ekpCatalog } from "@/lib/ekpAltfragen";
import { ROUND_SIZE } from "@/lib/altfragenCatalog";
import type { AssessmentSummary, AssessmentProgress } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { TrainingChoices } from "./TrainingChoices";

export function EkpCatalogCard({assessment,progress}:{assessment:AssessmentSummary;progress?:AssessmentProgress}) {
  const ekp = ekpCatalog(assessment.id);
  if (ekp?.tag!=="Altfrage") return null;
  const seen = assessment.questionIds.filter(id => (progress?.questionStats?.[id]?.seen ?? 0) > 0).length;
  const percent = assessment.questionCount ? Math.min(100, 100 * seen / assessment.questionCount) : 0;
  const percentLabel = percent > 0 && percent < 1 ? "<1" : percent > 99 && percent < 100 ? ">99" : Math.round(percent);
  const href = "/assessment/"+assessment.id+"?origin=altfragen";
  const title = "Altprüfungsfragen";
  const heading = `catalog-${assessment.id}`;
  return (
    <article className="ekp-catalog" data-source={ekp.tag} aria-labelledby={heading}>
      <Link href={href} prefetch={false} className="ekp-catalog-link">
        <span className="ekp-catalog-icon"><AtlasIcon name="archive" size={23} /></span>
        <h3 id={heading}>{title}</h3>
        <span className="ekp-catalog-open"><span>Öffnen</span><AtlasIcon name="arrowRight" size={17} /></span>
        <div className="ekp-catalog-count">
          <span>{seen} von {assessment.questionCount} Fragen gesehen</span>
          <strong>{percentLabel} %</strong>
        </div>
        <div className="altfragen-practice-progress" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </div>
      </Link>
      {currentPlan().mode!=="free" && assessment.questionCount >= ROUND_SIZE && (
        <TrainingChoices id={assessment.id} progress={{ [assessment.id]: progress }} sources={[assessment]}
          title={title} altfragen catalogLabel="Altprüfung" />
      )}
    </article>
  );
}
