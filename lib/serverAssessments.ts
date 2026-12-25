import {enabled, fixture, store, serve,readManifest,active,liveKey,version} from "./editorial/storage";
import { promises as fs } from "fs";
import path from "path";
import { validateAssessment } from "./assessmentValidator";
import { summarizeAssessment } from "./assessmentSummary";
import type {
  Assessment,
  LoadedAssessment,
  LoadedAssessmentSummary
} from "./types";

let assessmentFilesPromise: Promise<LoadedAssessment[]> | null = null;

export async function loadAssessmentFiles(): Promise<LoadedAssessment[]> {
  const files=await loadBaseFiles();
  if (!enabled()) return files;
  const {data:m}=await readManifest();
  const added=await Promise.all(Object.entries(m.sets).flatMap(([id,state])=>state.created&&liveKey(state)&&!state.hidden?[version(state.created,id)]:[]));
  const bases=[...files,...added.filter(x=>!files.some(r=>r.assessment?.id===x.id)).map(assessment=>({assessment,file:assessment.id+".json",errors:[],warnings:[]}))];
  const sets=(await Promise.all(bases.flatMap(r=>r.assessment?[active(r.assessment,m)]:[]))).filter((a):a is Assessment=>!!a);
  const byId=new Map(sets.map(a=>[a.id,a]));
  return bases.filter(r=>!r.assessment||byId.has(r.assessment.id)).map(r=>r.assessment?{...r,assessment:byId.get(r.assessment.id)!}:r);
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
  const loaded: LoadedAssessment[] = [];

  let files: string[] = [];
  try {
    files = (await fs.readdir(directory))
      .filter((file) => file.toLowerCase().endsWith(".json"))
      .sort((a, b) => a.localeCompare(b, "de", { numeric: true, sensitivity: "base" }));
  } catch {
    return [];
  }

  for (const file of files) {
    const fullPath = path.join(directory, file);

    try {
      const raw = JSON.parse(await fs.readFile(fullPath, "utf8")) as unknown;
      const result = validateAssessment(raw);

      if (result.ok) {
        loaded.push({
          file,
          assessment: result.value.active === false ? null : result.value,
          errors: result.value.active === false ? ["Assessment ist deaktiviert."] : [],
          warnings: result.warnings
        });
      } else {
        loaded.push({ file, assessment: null, errors: result.errors, warnings: [] });
      }
    } catch (error) {
      loaded.push({
        file,
        assessment: null,
        errors: [error instanceof Error ? error.message : "JSON konnte nicht gelesen werden."],
        warnings: []
      });
    }
  }

  if(fixture()){
    const extra=await store().get("fixture",{type:"json"}) as Assessment[];
    for(const a of extra||[]) loaded.unshift({file:a.id+".json",assessment:a,errors:[],warnings:[]});
  }
  return loaded;
}

export async function loadAssessmentSummaries(): Promise<LoadedAssessmentSummary[]> {
  const loaded = await loadAssessmentFiles();
  return loaded.map((item) => ({
    file: item.file,
    assessment: item.assessment ? summarizeAssessment(item.assessment) : null,
    errors: item.errors,
    warnings: item.warnings
  }));
}

export async function loadServerAssessmentById(id: string): Promise<Assessment | null> {
  const loaded = await loadBaseFiles();
  const a=loaded.find(item=>item.assessment?.id===id)?.assessment;
  if(a)return (await serve([a]))[0]||null;
  if(!enabled())return null;
  const {data:m}=await readManifest();
  const state=m.sets[id],key=liveKey(state);
  return state?.created&&key&&!state.hidden?active(await version(key,id),m):null;
}
