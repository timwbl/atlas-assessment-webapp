import {digest, enabled, fixture, liveKey, readManifest, version} from "@/lib/editorial/storage";
import {cookies} from "next/headers";
import {ADMIN_SESSION_COOKIE,verifyAdminSessionToken} from "@/lib/adminSession";
import { loadManagedAssessment } from "@/lib/serverManagedAltfragen";
import { managedCatalogs } from "@/lib/managedAltfragen";
import { EKP_CATALOGS } from "@/lib/ekpAltfragen";
import { NextResponse } from "next/server";
import { loadEkpAssessment, saveEkpAssessment, validateEkpCatalog } from "@/lib/serverEkpAltfragen";
import { summarizeAssessment } from "@/lib/assessmentSummary";
import { authenticateAltfragen, authenticateRequest } from "@/lib/serverAuth";
import { catalogResponse } from "@/lib/catalogResponse";
import { loadStudyCatalogs, saveEdition, saveMc1Catalogs, validateMc1Catalogs } from "@/lib/serverMc1Altfragen";

export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const MAX_MC1_IMPORT_BYTES = 512 * 1024;
const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const family = params.get("family");
    const readiness = params.get("view") === "readiness";
    const slots = managedCatalogs.filter(slot => family === null || slot.family === family);
    const managed = family !== null && slots.length > 0;
    if ((family !== null || readiness) && !managed && !["mc1","year1","ekp"].includes(family || ""))
      return error("Unbekannte Prüfung.",400);
    const status = await authenticateAltfragen(request);
    if (!status) return error("Bitte melde dich mit deinem ATLAS-Konto an.", 401);
    if (!status.access) return readiness
      ? NextResponse.json({access:false, assessments:[]}, {headers:HEADERS})
      : error("Die Altfragen-Freigabe fehlt.", 403);

    // One publication snapshot for this response. Summaries need neither
    // per-question digests nor the quiz rules and answer explanations.
    const [{data:manifest}, catalogs, ...ekp] = await Promise.all([
      readManifest(), managed ? [] : loadStudyCatalogs(family, true, readiness),
      ...(family && family !== "ekp" ? [] : EKP_CATALOGS.filter(item => item.tag === "Altfrage")
        .map(({ id }) => loadEkpAssessment(id, true, true, readiness)))
    ]);
    const now = Date.now();
    const rows = await Promise.all([...catalogs, ...ekp, ...slots].map(async base => {
      if (!base) return null;
      const state = manifest.sets["catalogId" in base ? base.catalogId : base.id];
      if (state?.hidden) return null;
      const key = liveKey(state, now);
      const current = "catalogId" in base ? await loadManagedAssessment(base.catalogId, manifest, now)
        : key ? await version(key, base.id) : base;
      if (!current || current.active === false) return null;
      const paused = new Set(state?.paused);
      const questions = paused.size ? current.questions.filter(q => !paused.has(q.id)) : current.questions;
      if (!questions.length) return null;
      if (readiness) {
        const {id, block, lectureCode, title, subject} = current;
        return {assessment:{id, block, lectureCode, title, subject, active:true,
          questionCount:questions.length, questionIds:questions.map(q => q.id)}};
      }
      const source = enabled() ? {...current, questions, contentVersion:key || digest(current)} : current;
      return {file:current.id + ".json", assessment:summarizeAssessment(source), errors:[], warnings:[]};
    }));
    const assessments = rows.filter(row => row !== null);
    const response = await catalogResponse(request, readiness ? {access:true, assessments} : {assessments}, HEADERS["Cache-Control"]);
    response.headers.append("Vary", HEADERS.Vary);
    return response;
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
      if(grouped&&Object.keys(m.sets).some(k=>k.startsWith("altfragen_j2_mc1_")||k.startsWith("altfragen_block_")))return error("Vorhandene Ausgaben im Prüffall bearbeiten.",409);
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
