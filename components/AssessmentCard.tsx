"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { EKP_CATALOG, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { prepareEkpSelfTest } from "@/lib/assessmentClient";
import { blockColor } from "@/lib/blockColors";
import { formatBlockLabel } from "@/lib/blockLabels";
import { getAssessmentSubject } from "@/lib/assessmentCatalog";
import { blockIdForContent } from "@/lib/studyProgram";
import { AtlasIcon, type AtlasIconName } from "./AtlasIcon";
import { CatalogCardHeader } from "./ui/CatalogCardHeader";

type Props = {
  assessment: AssessmentSummary;
  progress?: AssessmentProgress;
};

export function AssessmentCard({ assessment, progress }: Props) {
  const selfTest = isEkpSelfTest(assessment.id);
  const seen = selfTest
    ? assessment.questionIds.filter(id => (progress?.questionStats?.[id]?.seen ?? 0) > 0).length
    : Object.values(progress?.questionStats || {}).filter(stat => stat.seen > 0).length;
  const percent = assessment.questionCount ? Math.round((seen / assessment.questionCount) * 100) : 0;
  const masteredInExam = progress?.attempts.some((attempt) => attempt.mode === "exam" && attempt.score > 90) ?? false;
  const icons: Record<string, AtlasIconName> = {
    block1: "heart", block2: "cells", block3: "atom", block4: "pulse",
    block5: "ethics", block6: "planetary", block7: "psychosocial",
    block8: "movement", block9: "development", "j2-block1": "cardio",
    "j2-block2": "metabolism", "j2-block3": "kidney", "j2-block4": "blood",
    "j2-block5": "endocrine", "j2-block6": "neuro"
  };

  return (
    <Link
      className="catalog-card catalog-card--assessment"
      href={`/assessment/${assessment.id}`}
      onClick={selfTest ? prepareEkpSelfTest : undefined}
      prefetch={false}
      style={{ "--catalog-accent": blockColor(assessment.block) } as CSSProperties}
    >
      <CatalogCardHeader
        badge={`${percent}% gesehen`}
        description={selfTest ? undefined : getAssessmentSubject(assessment)}
        icon={selfTest ? "clipboard" : icons[blockIdForContent(assessment) || ""] || "book"}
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
