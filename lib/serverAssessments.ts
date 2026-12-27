import { assessmentIndex, indexedBase } from "./assessmentIndex";
import {enabled, fixture, store, readManifest, active, activeCreated, liveKey} from "./editorial/storage";
import { isEkpPractice } from "./ekpAltfragen";
import { promises as fs } from "fs";
import path from "path";
import sourceIndex from "./lectureSources.json";
import { learningDescription } from "./learningSources";
import { validateAssessment } from "./assessmentValidator";
import { summarizeAssessment } from "./assessmentSummary";
import { dailyTrainingScope, isAltfragenValue } from "./studyProgram";
import type {
  Assessment,
  AssessmentSummary,
  LoadedAssessment,
  LoadedAssessmentSummary
} from "./types";

const sources: Record<string,Pick<Assessment,"sourceCitation"|"scopeNote">> = sourceIndex;
export function publicAssessment(assessment:Assessment):Assessment {
  const credit="Basierend auf der Vorlesung Public Health Ethik von Caroline Brall.";
  if (assessment.id==="assessment_block5_kv05_public_health_ethik_v1" && !assessment.sourceCitation &&
      assessment.sourceSummary?.trim().endsWith(credit)) {
    return {...assessment,sourceSummary:assessment.sourceSummary.trim().slice(0,-credit.length).trim(),
      sourceCitation:"Caroline Brall · Vorlesung Public Health Ethik"};
  }
  const note=Object.hasOwn(sources,assessment.id) ? sources[assessment.id] : undefined;
  // Legacy reports are bound to the original ID. Validated subjects have already
  // been derived. An explicitly maintained citation supersedes the legacy index.
  return {...assessment,...(assessment.sourceCitation ? {} : note),
    sourceSummary: note && !assessment.sourceCitation ? "" : learningDescription(assessment)};
}

let assessmentFilesPromise: Promise<LoadedAssessment[]> | null = null;

export async function loadAssessmentFiles(acceptId: (id: string) => boolean = () => true): Promise<LoadedAssessment[]> {
  const files = (await loadBaseFiles()).filter(row => !row.assessment || acceptId(row.assessment.id));
  // Keep original metadata intact for editor digests and pinned round identities.
  if (!enabled()) return files.map(row => row.assessment ? {...row,assessment:publicAssessment(row.assessment)} : row);
  const {data:m}=await readManifest();
  const now = Date.now();
  const known = new Set(files.map(row => row.assessment?.id));
  const rows = await Promise.all([
    ...files.map(async row => {
      if (!row.assessment) return row;
      const current = await active(row.assessment, m, false, now);
      return current && { ...row, assessment: publicAssessment(current) };
    }),
    ...Object.keys(m.sets).map(async id => {
      if (known.has(id) || !acceptId(id)) return null;
      const current = await activeCreated(id, m, now);
      return current && {file:id+".json", assessment:publicAssessment(current), errors:[], warnings:[]};
    }),
  ]);
  return rows.filter((row): row is LoadedAssessment => row !== null);
}

// The build index is trusted, incoming composite question IDs are only a
// filter. Preserve file order and still validate scope, version, pauses and
// the complete selection in buildPracticeRound. An exam pool can also contain
// an edited or newly published set whose block changed since the build.
export function loadRoundCandidates(ids?:string[]): Promise<Assessment[]> {
  return ids
    ? candidateFiles({byId:id=>ids.some(q=>q.startsWith(id+"::"))})
    : candidateFiles({inPool:row=>isAltfragenValue(row.block)});
}

export function loadDailyCandidates(target: {block:string} | {sources:string[]}) {
  if ("block" in target) return candidateFiles({inPool:row=>dailyTrainingScope(row)===target.block});
  const sources = new Set(target.sources);
  return candidateFiles({byId:id=>sources.has(id)});
}

type Selection = { byId:(id:string)=>boolean } | { inPool:(row:AssessmentSummary)=>boolean };
async function candidateFiles(selection:Selection):Promise<Assessment[]> {
  const selected = (id:string) => !("byId" in selection) || selection.byId(id);
  const index = !fixture() && await assessmentIndex();
  if (!index) return (await loadAssessmentFiles(selected)).flatMap(row=>row.assessment ? [row.assessment] : []);
  const m = enabled() ? (await readManifest()).data : null;
  const now = Date.now();
  const tasks:Promise<Assessment | null>[]=[];
  const known = new Set<string>();
  for (const row of index) {
    if (!row.assessment) continue;
    const {id}=row.assessment;
    known.add(id);
    const state=m?.sets[id];
    if (!selected(id) || state?.hidden) continue;
    const key = liveKey(state, now);
    if ("inPool" in selection && (!key || key === row.revision) && !selection.inPool(row.assessment)) continue;
    tasks.push(indexedBase(row).then(base=>m ? active(base,m,false,now) : base));
  }
  if (m) for (const [id,state] of Object.entries(m.sets)) {
    if (!state.created || known.has(id) || state.hidden || !liveKey(state,now) || !selected(id)) continue;
    tasks.push(activeCreated(id,m,now));
  }
  return (await Promise.all(tasks)).flatMap(item=>item ? [publicAssessment(item)] : []);
}

export async function loadBaseFiles(refresh=false): Promise<LoadedAssessment[]> {
  if(refresh) assessmentFilesPromise=null;
  if (process.env.NODE_ENV === "production") {
    assessmentFilesPromise ||= readAssessmentFiles();
    return assessmentFilesPromise;
  }

  return readAssessmentFiles();
}

async function readAssessmentFiles(): Promise<LoadedAssessment[]> {
  const directory = path.join(process.cwd(), "public", "assessments");

  let files: string[] = [];
  try {
    files = (await fs.readdir(directory))
      .filter((file) => file.toLowerCase().endsWith(".json"))
      .sort((a, b) => a.localeCompare(b, "de", { numeric: true, sensitivity: "base" }));
  } catch {
    return [];
  }

  async function read(file:string):Promise<LoadedAssessment> {
    try {
      const raw = JSON.parse(await fs.readFile(path.join(directory,file),"utf8")) as unknown;
      const result = validateAssessment(raw);
      if (!result.ok) return {file,assessment:null,errors:result.errors,warnings:[]};
      const inactive = result.value.active===false;
      return { file, assessment: inactive ? null : result.value,
        errors: inactive ? ["Assessment ist deaktiviert."] : [], warnings: result.warnings };
    } catch (error) {
      return {file, assessment:null, errors:[error instanceof Error ? error.message : "JSON konnte nicht gelesen werden."], warnings:[]};
    }
  }
  // Keep file order deterministic and avoid hundreds of simultaneous reads
  // when the editorial index is cold or explicitly refreshed.
  const loaded:LoadedAssessment[]=[];
  for (let start=0; start<files.length; start+=12)
    loaded.push(...await Promise.all(files.slice(start,start+12).map(read)));

  if(fixture()){
    const extra=await store().get("fixture",{type:"json"}) as Assessment[];
    for(const a of extra||[]) loaded.unshift({file:a.id+".json",assessment:a,errors:[],warnings:[]});
  }
  return loaded;
}

function summarizeFiles(loaded: LoadedAssessment[]): LoadedAssessmentSummary[] {
  return loaded.map(item => ({...item, assessment: item.assessment ? summarizeAssessment(item.assessment) : null}));
}

export async function loadAssessmentSummaries(scope: "all" | "semester" | "ekp" = "all"): Promise<LoadedAssessmentSummary[]> {
  // Only the immutable EKP ID can be filtered before resolving a revision.
  // Other sets can change block or term in the editor.
  const acceptId = (id: string) => scope === "all" || (scope === "ekp" ? isEkpPractice(id) : !isEkpPractice(id));
  // Test databases can inject additional base sets between requests.
  if (fixture() || process.env.NODE_ENV !== "production") return summarizeFiles(await loadAssessmentFiles(acceptId));
  const [index, manifest] = await Promise.all([assessmentIndex(), enabled() ? readManifest() : null]);
  if (!index) return summarizeFiles(await loadAssessmentFiles(acceptId));
  const selected = index.filter(row => !row.assessment || acceptId(row.assessment.id));
  if (!manifest) return selected.map(({file, assessment, errors, warnings}) => ({file, assessment, errors, warnings}));
  const m = manifest.data;
  const now = Date.now();
  const ids = new Set(index.map(row => row.assessment?.id));
  // Do not cache the manifest, access decisions, or scheduled activation times.
  // Only changed/paused sets need question processing. The summary has no quiz
  // rules, answers, internal notes or per-question version hashes.
  const rows = await Promise.all(selected.map(async indexed => {
    const {revision, ...row} = indexed;
    if (!row.assessment) return row;
    const state = m.sets[row.assessment.id];
    if (state?.hidden) return null;
    const key = liveKey(state, now);
    if ((!key || key === revision) && !state?.paused?.length) {
      return {...row, assessment: {...row.assessment, contentVersion:revision}};
    }
    const current = await active(await indexedBase(indexed), m, false, now);
    return current && {...row, assessment: summarizeAssessment(current)};
  }));
  const added = await Promise.all(Object.entries(m.sets).map(async ([id,state]) => {
    if (ids.has(id) || !acceptId(id) || !state.created || state.hidden || !liveKey(state, now)) return null;
    const current = await activeCreated(id, m, now);
    return current && { file:id + ".json", assessment:summarizeAssessment(current), errors:[], warnings:[] };
  }));
  return [...rows, ...added].filter((row): row is LoadedAssessmentSummary => row !== null);
}

async function findBase(id: string) {
  const index = !fixture() && await assessmentIndex();
  if (!index) return (await loadBaseFiles()).find(r=>r.assessment?.id===id)?.assessment;
  const row = index.find(r=>r.assessment?.id===id);
  return row && indexedBase(row);
}

export async function loadServerAssessmentById(id: string): Promise<Assessment | null> {
  const [base, manifest] = await Promise.all([findBase(id), enabled() ? readManifest() : null]);
  if (!manifest) return base ? publicAssessment(base) : null;
  const m = manifest.data;
  const visible = base ? await active(base, m) : await activeCreated(id, m);
  return visible ? publicAssessment(visible) : null;
}
