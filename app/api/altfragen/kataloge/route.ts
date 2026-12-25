import {enabled,fixture,readManifest} from "@/lib/editorial/storage";
import {cookies} from "next/headers";
import {ADMIN_SESSION_COOKIE,verifyAdminSessionToken} from "@/lib/adminSession";
import { EKP_CATALOGS } from "@/lib/ekpAltfragen";
import { NextResponse } from "next/server";
import { loadEkpAssessment, saveEkpAssessment, validateEkpCatalog } from "@/lib/serverEkpAltfragen";
import { summarizeAssessment } from "@/lib/assessmentSummary";
import { authenticateRequest, canAccessAltfragen } from "@/lib/serverAuth";
import { loadStudyCatalogs, saveEdition, saveMc1Catalogs, validateMc1Catalogs } from "@/lib/serverMc1Altfragen";

export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const MAX_MC1_IMPORT_BYTES = 512 * 1024;
const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth) return error("Bitte melde dich mit deinem ATLAS-Konto an.", 401);
  if (!await canAccessAltfragen(auth)) return error("Die Altfragen-Freigabe fehlt.", 403);
  try {
    const family = new URL(request.url).searchParams.get("family");
    const [catalogs, ...ekp] = await Promise.all([
      loadStudyCatalogs(family),
      ...(family === "mc1" || family === "year1" ? [] : EKP_CATALOGS.filter(item => item.tag === "Altfrage").map(({ id }) => loadEkpAssessment(id)))
    ]);
    const assessments = [...catalogs, ...ekp.filter((entry) => entry !== null)].map((assessment) => ({
      file: `${assessment.id}.json`,
      assessment: summarizeAssessment(assessment),
      errors: [],
      warnings: [],
    }));
    return NextResponse.json({ assessments }, { headers: HEADERS });
  } catch {
    return error("Die geschützten Kataloge sind zurzeit nicht verfügbar.", 503);
  }
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth) return error("Bitte melde dich mit deinem ATLAS-Konto an.", 401);
  if (auth.profile.role !== "admin") return error("Der Import ist für Admin-Konten vorgesehen.", 403);
  if(enabled()&&!verifyAdminSessionToken((await cookies()).get(ADMIN_SESSION_COOKIE)?.value))return error("Admin-Sitzung abgelaufen.",401);
  if(fixture())return error("Erstimport in der isolierten Vorschau deaktiviert. Die Testkataloge sind bereits eingerichtet.",409);
  if (Number(request.headers.get("content-length") || 0) > MAX_IMPORT_BYTES) {
    return error("Die Importdatei ist zu gross.", 413);
  }
  const body = await request.text();
  if (Buffer.byteLength(body) > MAX_IMPORT_BYTES) return error("Die Importdatei ist zu gross.", 413);
  let catalogs;
  let ekp;
  try {
    const raw: unknown = JSON.parse(body);
    if(enabled()){
      const {data:m}=await readManifest();
      const grouped=Array.isArray(raw)||!!(raw&&typeof raw==="object"&&"kind" in raw);
      if(grouped&&Object.keys(m.sets).some(k=>k.startsWith("altfragen_j2_")||k.startsWith("altfragen_block_")))return error("Vorhandene Ausgaben im Prüffall bearbeiten.",409);
    }
    if (raw && typeof raw === "object" && "kind" in raw && raw.kind === "atlas-altfragen-edition-v1") {
      const result = await saveEdition(raw);
      if (!result) return error("Es ist bereits eine andere Ausgabe hinterlegt.", 409);
      return NextResponse.json(result, {headers:HEADERS});
    }
    if (Array.isArray(raw)) {
      if (Buffer.byteLength(body) > MAX_MC1_IMPORT_BYTES) return error("Die MC1-Importdatei ist zu gross.", 413);
      catalogs = validateMc1Catalogs(raw);
    } else {
      ekp = validateEkpCatalog(raw);
    }
  } catch (cause) {
    return error(cause instanceof SyntaxError ? "Die Importdatei enthält kein gültiges JSON."
      : cause instanceof Error ? cause.message : "Die Importdatei ist ungültig.", 400);
  }
  try {
    if (ekp) {
      if(enabled()&&await loadEkpAssessment(ekp.id,true,true))return error("Vorhandenen Katalog im Prüffall bearbeiten.",409);
      if (!await saveEkpAssessment(ekp,enabled())) return error("Der Katalog wurde geändert oder enthält bereits weitere Fragen. Bitte zuerst die aktuelle Version einbeziehen.", 409);
      return NextResponse.json({
        catalogCount: 1,
        questionCount: ekp.questions.length,
        draft: ekp.active === false
      }, { headers: HEADERS });
    }
    if (!catalogs || !await saveMc1Catalogs(catalogs)) {
      return error("Es liegt bereits eine andere MC1-Sammlung vor.", 409);
    }
    return NextResponse.json({
      catalogCount: catalogs.length,
      questionCount: catalogs.reduce((total, catalog) => total + catalog.questions.length, 0),
    }, { headers: HEADERS });
  } catch {
    return error("Der geschützte Speicher ist zurzeit nicht verfügbar.", 503);
  }
}
