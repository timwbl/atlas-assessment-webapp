import { NextResponse } from "next/server";
import { EKP_SELF_TEST_ID } from "@/lib/ekpAltfragen";
import { summarizeAssessment } from "@/lib/assessmentSummary";
import { authenticateWithRead } from "@/lib/serverAuth";
import { loadEkpAssessment } from "@/lib/serverEkpAltfragen";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

// The catalogue index is also available to daily-round accounts. Never serve
// solutions, drafts or a caller-supplied catalogue ID from this endpoint.
export async function GET(request: Request) {
  const result = await authenticateWithRead(request, () => loadEkpAssessment(EKP_SELF_TEST_ID, false, false, true))
    .catch(() => undefined);
  if (result === undefined) return NextResponse.json({}, { status:503, headers });
  if (!result) return NextResponse.json({}, { status:401, headers });
  const assessment = result.data;
  if (!assessment?.questions.length) return NextResponse.json({}, { status:404, headers });
  return NextResponse.json({ assessment:summarizeAssessment(assessment) }, { headers });
}
