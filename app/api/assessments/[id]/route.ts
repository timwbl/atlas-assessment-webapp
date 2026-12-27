import { toStudyMenu } from "@/lib/studyMenu";
import {historical,pinSources,sourceHeader} from "@/lib/editorial/storage";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { catalogResponse } from "@/lib/catalogResponse";
import { NextResponse } from "next/server";
import { buildPracticeRound, practiceScope } from "@/lib/practicePool";
import { loadRoundCandidates, loadServerAssessmentById, publicAssessment } from "@/lib/serverAssessments";
import { loadExamPool } from "@/lib/serverExamPool";
import { examPool, isProtectedAltfragenCatalog } from "@/lib/altfragenCatalog";
import { ekpCatalog, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { loadEkpAssessment } from "@/lib/serverEkpAltfragen";
import { authenticateAltfragen, authenticateWithRead } from "@/lib/serverAuth";
import { managedCatalog } from "@/lib/managedAltfragen";
import { loadManagedAssessment } from "@/lib/serverManagedAltfragen";
import { loadMc1Assessment } from "@/lib/serverMc1Altfragen";

export const dynamic = "force-dynamic";

async function privateResponse(request:Request, value:unknown) {
  const response = await catalogResponse(request,value,"private, no-store");
  response.headers.append("Vary","Authorization");
  return response;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const id = decodeURIComponent((await context.params).id);
  const requested=request.headers.get("x-atlas-version");
  if (isProtectedAltfragenCatalog(id)) {
    const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
    const unauthorized = () => NextResponse.json({ error: "Bitte melde dich mit deinem ATLAS-Konto an." }, { status: 401, headers });
    const missing = () => NextResponse.json({ error: "Katalog nicht gefunden." }, { status: 404, headers });
    if (isEkpSelfTest(id)) {
      const result = await authenticateWithRead(request, () => loadEkpAssessment(id, true));
      if (!result) return unauthorized();
      const { auth, data: assessment } = result;
      if (!assessment || (!assessment.active && auth.profile.role !== "admin")) return missing();
      const current=await historical(assessment,requested);
      return current?privateResponse(request,{assessment:current}):missing();
    }
    const status = await authenticateAltfragen(request).catch(()=>undefined);
    if (status===undefined) return NextResponse.json({error:"Freigabe nicht verfügbar."},{status:503,headers});
    if (!status) return unauthorized();
    const {auth,access} = status;
    if (!access) {
      return NextResponse.json({ error: "Die Altfragen-Freigabe fehlt." }, { status: 403, headers });
    }
    try {
      const assessment = examPool(id) ? await loadExamPool(id,sourceHeader(request.headers))
        : ekpCatalog(id) ? await loadEkpAssessment(id, auth.profile.role === "admin")
          : managedCatalog(id) ? await loadManagedAssessment(id) : await loadMc1Assessment(id);
      // Count only questions retained by the same deduplication as the quiz, without sending solutions.
      if (assessment && examPool(id) && new URL(request.url).searchParams.get("view") === "round") {
        const sources = new Map<string, string[]>();
        for (const {sourceAssessmentId, sourceQuestionId} of assessment.questions) {
          if (!sourceAssessmentId || !sourceQuestionId) continue;
          if (!sources.has(sourceAssessmentId)) sources.set(sourceAssessmentId, []);
          sources.get(sourceAssessmentId)!.push(sourceQuestionId);
        }
        return privateResponse(request,{ sources: Array.from(sources, ([id, questionIds]) => ({ id, questionIds })) });
      }
      const current=assessment&&await historical(assessment,requested);
      return current ? privateResponse(request,{assessment:current}) : missing();
    } catch {
      return NextResponse.json({ error: "Der Fragenkatalog ist zurzeit nicht verfügbar." }, { status: 503, headers });
    }
  }

  const loaded = await loadServerAssessmentById(id);
  const assessment = loaded&&await historical(loaded,requested);

  if (assessment && request.headers.get("x-atlas-practice-only")==="1" && isAltfragenBlock(assessment.block)) {
    return NextResponse.json({error:"Die persönliche Freigabe fehlt."},{status:403,headers:{"Cache-Control":"private, no-store"}});
  }

  if (!assessment) {
    return NextResponse.json(
      { error: "Assessment nicht gefunden." },
      { status: 404 }
    );
  }

  if (new URL(request.url).searchParams.get("view") === "menu" && !isAltfragenBlock(assessment.block)) {
    return catalogResponse(request, { menu: toStudyMenu(publicAssessment(assessment)) },
      assessment.contentVersion ? "private, no-store" : "private, max-age=0, must-revalidate");
  }
  return catalogResponse(request, { assessment: publicAssessment(assessment) }, "private, no-store");
}

// The client selects IDs from lightweight summaries. Validate the entire scope
// again here, then return only this round, never the whole semester.
export async function POST(request:Request,context:{params:Promise<{id:string}>}) {
  const scope = practiceScope((await context.params).id);
  const headers = {"Cache-Control":"private, no-store",Vary:"Authorization"};
  if (!scope) return NextResponse.json({error:"Ungültiger Bereich."},{status:404,headers});
  const ids:unknown = await request.json().catch(()=>null);
  if (!Array.isArray(ids) || !ids.length || ids.length>35 || new Set(ids).size!==ids.length ||
      !ids.every(id=>typeof id==="string" && id.length<=500)) {
    return NextResponse.json({error:"Ungültige Auswahl."},{status:400,headers});
  }
  const current=await loadRoundCandidates(ids);
  let bank;
  try{bank=await pinSources(current,sourceHeader(request.headers))}catch{
    return NextResponse.json({error:"Eine frühere Fassung fehlt."},{status:409,headers})
  }
  const assessment = buildPracticeRound(scope,bank,ids);
  return assessment ? privateResponse(request,{assessment})
    : NextResponse.json({error:"Der Fragenkatalog hat sich geändert."},{status:409,headers});
}
