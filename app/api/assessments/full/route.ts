import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { NextResponse } from "next/server";
import { loadAssessmentFiles } from "@/lib/serverAssessments";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const assessments = await loadAssessmentFiles();

  return NextResponse.json(
    { assessments: request?.headers?.get("x-atlas-practice-only")==="1"
      ? assessments.filter(row=>!row.assessment || !isAltfragenBlock(row.assessment.block)) : assessments },
    {
      headers: {
        "Cache-Control": "private, no-store, max-age=0, must-revalidate",
        Pragma: "no-cache",
        Expires: "0"
      }
    }
  );
}
