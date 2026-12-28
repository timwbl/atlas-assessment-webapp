import { publishedPsychology } from "@/lib/psychology";
import { psychologyId } from "@/lib/studyArea";
import { authenticatePsychology } from "@/lib/serverAuth";
import { createHash } from "node:crypto";
import {enabled,historical,store as privateStore,readManifest} from "@/lib/editorial/storage";
import {ADMIN_SESSION_COOKIE,verifyAdminSessionToken} from "@/lib/adminSession";
import {cookies} from "next/headers";
import { NextResponse } from "next/server";
import { authenticateRequest, canAccessAltfragen } from "@/lib/serverAuth";
import { loadServerAssessmentById } from "@/lib/serverAssessments";
import { managedCatalog } from "@/lib/managedAltfragen";
import { loadManagedAssessment } from "@/lib/serverManagedAltfragen";
import { loadMc1Assessment } from "@/lib/serverMc1Altfragen";
import { loadEkpAssessment } from "@/lib/serverEkpAltfragen";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { isYearOneCatalog, mc1Catalog } from "@/lib/mc1Altfragen";
import { ekpCatalog, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { reportReasons, type QuestionReport } from "@/lib/questionReports";

export const dynamic = "force-dynamic";
function response(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
}
function store(psychology:boolean) {
  return privateStore(psychology ? "atlas-psychology-reports" : "atlas-question-reports");
}
async function input(request: Request) {
  if (Number(request.headers.get("content-length")) > 6000) return null;
  const body = await request.text();
  if (body.length > 6000) return null;
  try { return JSON.parse(body) as Record<string, unknown>; } catch { return null; }
}
const unavailable = () => response({ error: "Meldungen sind momentan nicht verfügbar." }, 503);

export async function POST(request: Request) {
  const psychology=new URL(request.url).searchParams.get("area")==="psychology";
  const auth = psychology ? await authenticatePsychology(request) : await authenticateRequest(request);
  if (!auth) return response({ error: "Bitte erneut anmelden." }, 401);
  const { assessmentId, questionId, reason, note, optionId, sourceVersion } = await input(request) || {};
  if (typeof assessmentId !== "string" || typeof questionId !== "string" || typeof reason !== "string"
    || !reportReasons.some((item) => item === reason) || typeof note !== "string" || note.length > 600)
    return response({ error: "Bitte prüfe deine Angaben." }, 400);
  try {
    if(psychology !== psychologyId(assessmentId))return response({},404);
    const ekp = ekpCatalog(assessmentId);
    const mc1 = mc1Catalog(assessmentId) || isYearOneCatalog(assessmentId);
    const managed = managedCatalog(assessmentId);
    const protectedContent = !!(ekp || mc1 || managed) && !isEkpSelfTest(assessmentId);
    if (protectedContent && !await canAccessAltfragen(auth)) return response({}, 403);
    const loaded = psychology ? null : ekp ? await loadEkpAssessment(assessmentId)
      : managed ? await loadManagedAssessment(assessmentId)
      : mc1 ? await loadMc1Assessment(assessmentId) : await loadServerAssessmentById(assessmentId);
    if(sourceVersion&&(typeof sourceVersion!=="string"||!/^[0-9a-f]{32}$/.test(sourceVersion)))return response({error:"Fassung ungültig."},400);
    const assessment=psychology ? await publishedPsychology(assessmentId,typeof sourceVersion==="string"?sourceVersion:null) : loaded&&await historical(loaded,typeof sourceVersion==="string"?sourceVersion:null);
    if (assessment && !protectedContent && isAltfragenBlock(assessment.block) && !await canAccessAltfragen(auth))
      return response({}, 403);
    const question = assessment?.questions.find((item) => item.id === questionId);
    if (!assessment || !question) return response({ error: "Frage nicht gefunden." }, 404);
    // Repeated submissions update a single private report for this account and question.
    const id = createHash("sha256").update(JSON.stringify([auth.user.id, assessmentId, questionId])).digest("hex");
    if(optionId&&(typeof optionId!=="string"||!question.options.some(o=>o.id===optionId)))return response({error:"Die Antwort gehört zu einer anderen Fassung."},409);
    const report: QuestionReport = { id, assessmentId, questionId, title: assessment.title,
      version:question.contentVersion,...(typeof optionId==="string"&&optionId?{optionId}:{}),
      stem: question.stem, reason, note: note.trim(), updatedAt: new Date().toISOString(), resolved: false };
    await store(psychology).setJSON(id, report);
    return response({ ok: true });
  } catch { return unavailable(); }
}

export async function GET(request: Request) {
  const psychology=new URL(request.url).searchParams.get("area")==="psychology";
  const auth = psychology ? await authenticatePsychology(request) : await authenticateRequest(request);
  if (auth?.profile.role !== "admin") return response({ error: "Adminzugang erforderlich." }, 403);
  try {
    if(!psychology&&enabled()&&!verifyAdminSessionToken((await cookies()).get(ADMIN_SESSION_COOKIE)?.value))return response({},401);
    const m=psychology ? null : (await readManifest()).data;
    const storage = store(psychology);
    const { blobs } = await storage.list();
    const reports: QuestionReport[] = [];
    for (let i = 0; i < blobs.length; i += 12) {
      const batch = await Promise.all(blobs.slice(i, i + 12).map(({ key }:{key:string}) => storage.get(key, { type: "json" })));
      for (const report of batch) if (report) reports.push({...report,resolved:report.resolved||m?.resolved[report.id]?.stamp===report.updatedAt});
    }
    return response({ reports: reports.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
  } catch { return unavailable(); }
}

export async function PATCH(request: Request) {
  const psychology=new URL(request.url).searchParams.get("area")==="psychology";
  const auth = psychology ? await authenticatePsychology(request) : await authenticateRequest(request);
  if (auth?.profile.role !== "admin") return response({}, 403);
  if(!psychology&&enabled())return response({error:"Meldungen im Prüffall mit Begründung abschliessen."},409);
  const { id, resolved, updatedAt } = await input(request) || {};
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) || typeof resolved !== "boolean") return response({}, 400);
  try {
    const storage = store(psychology);
    const entry = await storage.getWithMetadata(id, { type: "json" });
    if (!entry) return response({}, 404);
    if (entry.data.updatedAt !== updatedAt) return response({ error: "Meldung wurde geändert. Bitte neu laden." }, 409);
    const report = { ...entry.data, resolved, updatedAt: new Date().toISOString() };
    const saved = await storage.setJSON(id, report, { onlyIfMatch: entry.etag });
    return saved.modified ? response({ report }) : response({ error: "Bitte neu laden." }, 409);
  } catch { return unavailable(); }
}
