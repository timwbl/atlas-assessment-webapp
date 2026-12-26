import "server-only";
import {serve,fixture,store as privateStore} from "./editorial/storage";
import { createHash } from "node:crypto";
import { isLegacyMc1Series, isYearOneCatalog, yearOneCatalogIds, mc1Destination } from "./mc1Altfragen";
import { explanationErrors, normalizeStructuredExplanation } from "./assessmentValidator";
import type { StructuredQuestionExplanation } from "./types";
import { validateAssessment } from "./assessmentValidator";
import { MC1_CATALOGS, mc1Catalog } from "./mc1Altfragen";
import type { Assessment } from "./types";

const STORE = "atlas-altfragen";
const KEY = "hs2026-mc1";

function store() {
  return privateStore(STORE);
}

export function validateMc1Catalogs(raw: unknown): Assessment[] {
  if (!Array.isArray(raw) || raw.length !== MC1_CATALOGS.length) {
    throw new Error("Erwartet wird eine JSON-Datei mit allen sechs MC1-Katalogen.");
  }

  const byId = new Map<string, Assessment>();
  const questionIds = new Set<string>();
  for (const item of raw) {
    const result = validateAssessment(item);
    if (!result.ok) throw new Error(result.errors.join(" "));
    const assessment = result.value;
    const spec = mc1Catalog(assessment.id);
    if (!spec || byId.has(assessment.id) || !assessment.active || assessment.questions.length !== spec.count) {
      throw new Error("Die Katalogkennungen oder Fragenzahlen stimmen nicht mit der MC1-Auswahl überein.");
    }
    const objectiveIds = new Set(assessment.learningObjectives.map((objective) => objective.id));
    for (const question of assessment.questions) {
      if (questionIds.has(question.id) || !question.explanation || !objectiveIds.has(question.learningObjectiveId)) {
        throw new Error("Die Fragen benötigen eindeutige Kennungen, Lernziele und Begründungen.");
      }
      questionIds.add(question.id);
    }
    const block = spec.blocks.length === 1 ? `J2 Block ${spec.blocks[0].slice(-1)}` : "J2 Blöcke 1–3";
    byId.set(assessment.id, { ...assessment, block: `Altfragen · ${block}` });
  }
  return MC1_CATALOGS.map(({ id }) => byId.get(id)!);
}

const EDITION_KEY = "altfragen-edition-2026-12-v1";
type Edition = { firstYear: Assessment[]; mc1: Record<string,StructuredQuestionExplanation>; digest:string };

export function mc1Digest(catalogs:Assessment[]) {
  const input = catalogs.flatMap(c => c.questions.map(q =>
    [c.id,q.id,q.type,q.stem,q.options.map(o=>[o.id,o.text,o.correct])]));
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

// The full original is immutable. A separately validated edition adds explanations
// to exactly the questions they were written for and supplies the SJ1 selection.
export function validateEdition(raw:unknown, base:Assessment[]): Edition {
  if (!raw || typeof raw!=="object" || !("firstYear" in raw) || !Array.isArray(raw.firstYear)
    || !("mc1" in raw) || !raw.mc1 || typeof raw.mc1!=="object"
    || !("digest" in raw) || raw.digest!==mc1Digest(base) || base.length!==6)
    throw new Error("Die Referenz passt nicht zum aktuellen MC1-Original.");
  const seen=new Set<string>();
  const firstYear=raw.firstYear.map((item,index)=>{
    const result=validateAssessment(item);
    if(!result.ok) throw new Error(result.errors.slice(0,3).join(" "));
    const catalog=result.value;
    if(!catalog.active || catalog.id!==yearOneCatalogIds[index] || catalog.block!=="Altfragen"
      || catalog.title!=="Altfragen Block "+(index+1)) throw new Error("Ungültiger Katalog im ersten Studienjahr.");
    for(const q of catalog.questions) {
      if(seen.has(q.id) || !q.id.startsWith("b"+(index+1)+"_") || q.reviewStatus!=="reviewed")
        throw new Error("Kennung oder Prüfung fehlt für "+q.id);
      seen.add(q.id);
    }
    return catalog;
  });
  if(firstYear.length!==9) throw new Error("Alle neun Blöcke des ersten Studienjahres sind erforderlich.");
  const answers=raw.mc1 as Record<string,unknown>;
  const mc1:Edition["mc1"]={};
  for (const q of base.flatMap(c=>c.questions)) {
    const solution=normalizeStructuredExplanation(answers[q.id]);
    if(!solution) throw new Error("Fehlende Begründung für "+q.id);
    mc1[q.id]=solution;
  }
  if(Object.keys(answers).length!==Object.keys(mc1).length) throw new Error("Unbekannte Frage in MC1.");
  const errors=[...firstYear,...groupMc1Catalogs(base,mc1)].flatMap(explanationErrors);
  if(errors.length) throw new Error(errors.slice(0,4).join(" "));
  return {firstYear,mc1,digest:raw.digest};
}

export function groupMc1Catalogs(base:Assessment[], solutions?:Edition["mc1"]) {
  const assigned=base.filter(c=>!isLegacyMc1Series(c.id)).map(c=>({...c,questions:[...c.questions]}));
  for(const source of base.filter(c=>isLegacyMc1Series(c.id))) {
    for(const q of source.questions) {
      const destination=mc1Destination(q.id);
      const block=q.blockId || (destination && mc1Catalog(destination)?.blocks[0]);
      const target=assigned.find(c=>mc1Catalog(c.id)?.blocks.length===1 &&
        mc1Catalog(c.id)?.blocks[0]===block);
      if(!target || (destination && destination!==target.id) ||
        !target.learningObjectives.some(o=>o.id===q.learningObjectiveId)) {
        throw new Error("Blockzuordnung fehlt für "+q.id);
      }
      target.questions.push(q);
    }
  }
  if(solutions) for(const c of assigned) {
    c.questions=c.questions.map(q=>({...q,structuredExplanation:solutions[q.id]}));
  }
  return assigned;
}

// Private base files only. Every request revalidates against the strongly
// consistent store. Never cache the manifest, permissions or a served edition.
function conditionalFile<T>(key: string, parse: (raw: unknown) => T) {
  let saved: {etag:string; value:T} | undefined;
  return async () => {
    const previous = saved;
    const blob = await store().getWithMetadata(key, {type:"text", etag:previous?.etag});
    if (!blob) { saved = undefined; return null; }
    if (blob.data === null && previous) return previous.value;
    if (typeof blob.data !== "string") throw new Error("Unvollständige Ausgabe");
    const value = parse(JSON.parse(blob.data));
    saved = blob.etag ? {etag:blob.etag, value} : undefined;
    return value;
  };
}
const readOriginal = conditionalFile(KEY, validateMc1Catalogs);
const readPublishedEdition = conditionalFile(EDITION_KEY, raw => raw as Edition);
async function originalMc1() { return (await readOriginal()) ?? []; }
export async function readEdition() {
  if(fixture())return null;
  return readPublishedEdition();
}

export async function saveEdition(raw:unknown) {
  const edition=validateEdition(raw,await originalMc1());
  const result=await store().setJSON(EDITION_KEY,edition,{onlyIfNew:true});
  const saved=await readEdition();
  if(!saved || JSON.stringify(saved)!==JSON.stringify(edition)) return null;
  return {catalogCount:edition.firstYear.length+4,
    questionCount:edition.firstYear.reduce((n,c)=>n+c.questions.length,0)+Object.keys(edition.mc1).length,
    imported:result.modified};
}

export async function loadMc1Catalogs(edition=readEdition(),raw=false): Promise<Assessment[]> {
  const items=await baseMc1(edition);
  return raw?items:serve(items);
}
async function baseMc1(edition:ReturnType<typeof readEdition>){
  if(fixture()) return await privateStore().get("mc1",{type:"json"}) as Assessment[]||[];
  const [base,extra]=await Promise.all([originalMc1(),edition]);
  return groupMc1Catalogs(base,extra && extra.digest===mc1Digest(base) ? extra.mc1 : undefined);
}

export async function loadYearOneCatalogs(edition=readEdition(),raw=false): Promise<Assessment[]> {
  const items=await baseYearOne(edition);
  return raw?items:serve(items);
}
async function baseYearOne(edition:ReturnType<typeof readEdition>){
  if(fixture()) return await privateStore().get("year1",{type:"json"}) as Assessment[]||[];
  const saved=await edition;
  if(saved) return saved.firstYear;
  // Bundle the historical fallback server-side. A deployed function need not
  // have the checkout's directory tree or run with the checkout as its cwd.
  const { archive } = await import("./yearOneArchive");
  return archive.map((item,i)=>{
    const result=validateAssessment(item);
    if(!result.ok || result.value.id!==yearOneCatalogIds[i]) throw new Error("Das Archiv ist unvollständig.");
    return result.value;
  });
}
export async function loadStudyCatalogs(family:string|null, raw=false, readiness=false) {
  if(family==="ekp") return [];
  // The MC1 edition adds explanations only. Question IDs, grouping and
  // pauses are independent of it. Year one still needs the published edition.
  const edition=readiness && family==="mc1" ? Promise.resolve(null) : readEdition();
  const [yearOne,mc1]=await Promise.all([
    family==="mc1" ? [] : loadYearOneCatalogs(edition,raw),
    family==="year1" ? [] : loadMc1Catalogs(edition,raw)
  ]);
  return [...mc1,...yearOne];
}

export async function loadMc1Assessment(id: string): Promise<Assessment | null> {
  if (!isYearOneCatalog(id) && !mc1Catalog(id)) return null;
  const edition=readEdition();
  const sources=await (isYearOneCatalog(id) ? baseYearOne(edition) : baseMc1(edition));
  const item=sources.find(a=>a.id===id);
  return item ? (await serve([item]))[0] ?? null : null;
}

export async function saveMc1Catalogs(catalogs: Assessment[]): Promise<boolean> {
  const storage = store();
  const result = await storage.setJSON(KEY, catalogs, { onlyIfNew: true });
  if (result.modified) return true;
  const saved = await storage.get(KEY, { type: "json" });
  return JSON.stringify(saved) === JSON.stringify(catalogs);
}
