import {historical,pinSources,sourceHeader} from "@/lib/editorial/storage";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { NextResponse } from "next/server";
import { buildPracticeRound, practiceScope } from "@/lib/practicePool";
import { loadAssessmentFiles, loadServerAssessmentById } from "@/lib/serverAssessments";
import { loadExamPool } from "@/lib/serverExamPool";
import { examPool, isProtectedAltfragenCatalog } from "@/lib/altfragenCatalog";
import { ekpCatalog, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { loadEkpAssessment } from "@/lib/serverEkpAltfragen";
import { authenticateRequest, authenticateWithRead, canAccessAltfragen } from "@/lib/serverAuth";
import { loadMc1Assessment } from "@/lib/serverMc1Altfragen";

export const dynamic = "force-dynamic";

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
      return current?NextResponse.json({ assessment:current }, { headers }):missing();
    }
    const auth = await authenticateRequest(request);
    if (!auth) return unauthorized();
    if (!await canAccessAltfragen(auth)) {
      return NextResponse.json({ error: "Die Altfragen-Freigabe fehlt." }, { status: 403, headers });
    }
    try {
      const assessment = examPool(id) ? await loadExamPool(id,sourceHeader(request.headers))
        : ekpCatalog(id) ? await loadEkpAssessment(id, auth.profile.role === "admin")
          : await loadMc1Assessment(id);
      // Count only questions retained by the same deduplication as the quiz, without sending solutions.
      if (assessment && examPool(id) && new URL(request.url).searchParams.get("view") === "round") {
        const sources = new Map<string, string[]>();
        for (const {sourceAssessmentId, sourceQuestionId} of assessment.questions) {
          if (!sourceAssessmentId || !sourceQuestionId) continue;
          if (!sources.has(sourceAssessmentId)) sources.set(sourceAssessmentId, []);
          sources.get(sourceAssessmentId)!.push(sourceQuestionId);
        }
        return NextResponse.json({ sources: Array.from(sources, ([id, questionIds]) => ({ id, questionIds })) }, { headers });
      }
      const current=assessment&&await historical(assessment,requested);
      return current ? NextResponse.json({ assessment:current }, { headers }) : missing();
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

  return NextResponse.json(
    { assessment },
    {
      headers: {
        "Cache-Control": "private, no-store"
      }
    }
  );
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
  const files = await loadAssessmentFiles();
  const current=files.flatMap(row=>row.assessment?[row.assessment]:[]);
  let bank;
  try{bank=await pinSources(current,sourceHeader(request.headers))}catch{
    return NextResponse.json({error:"Eine frühere Fassung fehlt."},{status:409,headers})
  }
  const assessment = buildPracticeRound(scope,bank,ids);
  return assessment ? NextResponse.json({assessment},{headers})
    : NextResponse.json({error:"Der Fragenkatalog hat sich geändert."},{status:409,headers});
}
