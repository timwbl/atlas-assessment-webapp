import { NextResponse } from "next/server";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { loadAssessmentFiles } from "@/lib/serverAssessments";

export const dynamic = "force-dynamic";

export async function GET() {
  let exercises = 0;
  let pastExams = 0;
  let questions = 0;
  for (const { assessment } of await loadAssessmentFiles()) {
    if (!assessment) continue;
    if (isAltfragenBlock(assessment.block)) pastExams += 1;
    else exercises += 1;
    questions += assessment.questions.length;
  }
  return NextResponse.json({ exercises, pastExams, questions });
}
