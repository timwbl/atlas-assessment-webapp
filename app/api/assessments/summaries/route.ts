import {
  defaultStudySettings,
  matchesStudyProfile,
  settingsForSemester,
  studyProfileForLegacyId,
} from "@/lib/studyProgram";
import { isEkpPractice } from "@/lib/ekpAltfragen";
import { enabled } from "@/lib/editorial/storage";
import { catalogResponse } from "@/lib/catalogResponse";
import { loadAssessmentSummaries } from "@/lib/serverAssessments";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const semester = new URL(request.url).searchParams.get("semester");
  const term = semester && studyProfileForLegacyId(semester);
  if (semester !== null && semester !== "EKP" && !term)
    return new Response(null, { status: 400, headers: { "Cache-Control": "no-store" } });
  const profile = term && settingsForSemester(defaultStudySettings(), term.semester, term.studyYear);
  const rows = await loadAssessmentSummaries(semester === "EKP" ? "ekp" : profile ? "semester" : "all");
  // Keep the domain model compatible with cached full records and the editor.
  // A list needs neither source reports nor file names and validation details.
  const assessments = rows.flatMap(({ assessment }) =>
    assessment && assessment.questionCount > 0 && (semester === "EKP" ? isEkpPractice(assessment.id) : !profile || matchesStudyProfile(assessment, profile))
      ? [
          {
            assessment: { ...assessment, sourceSummary: undefined },
          },
        ]
      : [],
  );
  const versioned = enabled() || assessments.some((row) => row.assessment.contentVersion);
  return catalogResponse(
    request,
    { assessments },
    versioned ? "private, no-store" : "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
  );
}
