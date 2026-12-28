"use client";

import { currentQuestionStats } from "@/lib/currentQuestionStats";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { EKP_CATALOG, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { prepareEkpSelfTest } from "@/lib/assessmentClient";
import { blockColor } from "@/lib/blockColors";
import { formatBlockLabel } from "@/lib/blockLabels";
import { getAssessmentSubject } from "@/lib/assessmentCatalog";
import { blockIdForContent } from "@/lib/studyProgram";
import { AtlasIcon } from "./AtlasIcon";
import { blockIcons } from "./blockIcons";
import { CatalogCardHeader } from "./ui/CatalogCardHeader";

type Props = {
  assessment: AssessmentSummary;
  progress?: AssessmentProgress;
};

export function AssessmentCard({ assessment, progress }: Props) {
  const selfTest = isEkpSelfTest(assessment.id);
  const seen = currentQuestionStats(assessment.questionIds, progress).filter(stat => stat.seen > 0).length;
  const percent = assessment.questionCount ? Math.round((seen / assessment.questionCount) * 100) : 0;
  const masteredInExam = progress?.attempts.some((attempt) => attempt.mode === "exam" && attempt.score > 90) ?? false;


  return (
    <Link
      className="catalog-card catalog-card--assessment"
      href={`${assessment.id.startsWith("psy_") ? "/psychology" : ""}/assessment/${assessment.id}`}
      onClick={selfTest ? prepareEkpSelfTest : undefined}
      prefetch={false}
      style={{ "--catalog-accent": blockColor(assessment.block) } as CSSProperties}
    >
      <CatalogCardHeader
        badge={`${percent}% gesehen`}
        description={selfTest || assessment.id.startsWith("psy_") ? undefined : getAssessmentSubject(assessment)}
        icon={selfTest ? "clipboard" : blockIcons[blockIdForContent(assessment) || ""] || "book"}
        label={selfTest ? `${EKP_CATALOG.yearLabel} · ${EKP_CATALOG.title}` : `${assessment.lectureCode} · ${formatBlockLabel(assessment.block)}`}
        title={selfTest ? "Selbsttestfragen" : assessment.title}
      />
      <div className="catalog-card-progress" aria-label={`${percent}% gesehen`}>
        <span style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <div className="catalog-card-footer">
        <span>{assessment.questionCount} Fragen</span>
        {masteredInExam && (
          <span className="catalog-card-mastery" aria-label="Prüfungsmodus über 90 Prozent bestanden" role="img" title="Prüfungsmodus über 90%">
            <AtlasIcon name="star" size={16} fill="currentColor" />
          </span>
        )}
        <strong className="catalog-card-action">Öffnen <AtlasIcon name="arrowRight" size={14} /></strong>
      </div>
    </Link>
  );
}
