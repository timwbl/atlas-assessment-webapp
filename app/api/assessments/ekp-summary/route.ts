import { NextResponse } from "next/server";
import { EKP_SELF_TEST_ID } from "@/lib/ekpAltfragen";
import { summarizeAssessment } from "@/lib/assessmentSummary";
import { authenticateRequest } from "@/lib/serverAuth";
import { loadEkpAssessment } from "@/lib/serverEkpAltfragen";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

// The catalogue index is also available to daily-round accounts. Never serve
// solutions, drafts or a caller-supplied catalogue ID from this endpoint.
export async function GET(request: Request) {
  if (!await authenticateRequest(request)) return NextResponse.json({}, { status:401, headers });
  const assessment = await loadEkpAssessment(EKP_SELF_TEST_ID);
  if (!assessment) return NextResponse.json({}, { status:404, headers });
  return NextResponse.json({ assessment:summarizeAssessment(assessment) }, { headers });
}
