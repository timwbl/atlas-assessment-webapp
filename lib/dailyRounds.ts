import { createHash, randomInt, randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { dailyTrainingScope, isAltfragenValue, isThreeDContent } from "./studyProgram";
import type { Assessment } from "./types";

type Grant = {versions?:Record<string,string>;id:string; kind:"practice"|"short"; target:string; refs:[string,string][]; finished:boolean; attempt:string};
type Day = {day:string; grants:Grant[]};
const calendar = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Zurich",year:"numeric",month:"2-digit",day:"2-digit"});
export const localDay = (now = Date.now()) => calendar.format(now);

export class DailyError extends Error {
  constructor(message:string, readonly status=400) { super(message); }
}
export function publicDay(day:Day) {
  return {
    day:day.day, rounds:day.grants.map(({id,kind,target,finished})=>({id,kind,target,finished}))
  };
}
export type DailyStatus = ReturnType<typeof publicDay>;

export function practiceOnly(assessment:Assessment) {
  return assessment.active !== false && !isAltfragenValue(assessment.block) && !isThreeDContent(assessment)
    && !/prüfungssimulation|pruefungssimulation/i.test(assessment.title+" "+assessment.block);
}

export function grantDay(day: Day, bank: Assessment[], kind: Grant["kind"], target: string, attempt: string): Day {
  const existing = day.grants.find(row=>row.attempt===attempt);
  if (existing) {
    if (existing.kind!==kind || existing.target!==target) throw new DailyError("Bitte aktualisiere deine Rundenauswahl.",409);
    return day;
  }
  if (day.grants.filter(g=>g.kind===kind).length >= (kind==="practice" ? 1 : 5)) {
    throw new DailyError("Deine heutigen Runden sind aufgebraucht. Ab Mitternacht kannst du wieder starten.",409);
  }
  const refs:[string,string][] = [];
  for (const a of bank) {
    if (!practiceOnly(a) || (kind==="practice" ? a.id : dailyTrainingScope(a))!==target) continue;
    for (const q of a.questions) refs.push([a.id,q.id]);
  }
  if (kind==="short") {
    if (refs.length<5) throw new DailyError("Für diesen Block fehlen noch Fragen.",404);
    // Prefer fresh questions within a day, sample without replacement within a session.
    const used = new Set(day.grants.flatMap(g=>g.refs.map(r=>JSON.stringify(r))));
    for(let n=refs.length-1;n>0;n--){
      const i=randomInt(n+1);
      [refs[i],refs[n]]=[refs[n],refs[i]];
    }
    refs.sort((a,b)=>Number(used.has(JSON.stringify(a)))-Number(used.has(JSON.stringify(b))));
    refs.length = 5;
  }
  if (!refs.length) throw new DailyError("Keine passende Übung gefunden.",404);
  const versions=Object.fromEntries(bank.filter(a=>a.contentVersion&&refs.some(([id])=>id===a.id)).map(a=>[a.id,a.contentVersion!]));
  return {day:day.day,grants:[...day.grants,{...(Object.keys(versions).length?{versions}:{}),id:"atlas_day_"+randomUUID(),kind,target,attempt,refs,finished:false}]};
}

export function renderGrant(grant:Grant, bank:Assessment[]):Assessment {
  if (grant.finished) throw new DailyError("Diese Runde ist bereits abgeschlossen.",409);
  const byId = new Map(bank.filter(practiceOnly).map(a=>[a.id,a]));
  const first = byId.get(grant.refs[0][0]);
  if (!first) throw new DailyError("Übung nicht verfügbar.",404);
  const questions = grant.refs.map(([a,q])=>{
    const source = byId.get(a);
    const question = source?.questions.find(item=>item.id===q);
    if (!question || !source || (grant.kind==="practice" ? a : dailyTrainingScope(source))!==grant.target)
      throw new DailyError("Der Katalog wurde aktualisiert. Bitte wende dich an den Support.",409);
    return {...question,id:`${a}:${q}`,sourceAssessmentId:a,sourceQuestionId:q,...(source.contentVersion?{sourceVersion:source.contentVersion}:{}),
      learningObjectiveId:`${a}:${question.learningObjectiveId}`};
  });
  const unique = new Set(grant.refs.map(([a])=>a));
  return { ...first, id:grant.id, questions,
    title:grant.kind==="short" ? "Kurzrunde · 5 Fragen" : first.title,
    learningObjectives:[...unique].flatMap(a=>byId.get(a)!.learningObjectives.map(o=>({...o,id:`${a}:${o.id}`})))
  };
}

export async function quota(userId:string, action?:(day:Day)=>Day, now = Date.now()) {
  const store=getStore({name:"atlas-daily-rounds",region:"eu-central-1",consistency:"strong"});
  const key=createHash("sha256").update("daily:"+userId).digest("hex");
  const today=localDay(now);
  for(let i=0;i<8;i++) {
    const entry=await store.getWithMetadata(key,{type:"json"});
    const stored = entry?.data as Day|undefined;
    if (stored && stored.day>today) throw new DailyError("Der Tag hat gewechselt. Bitte aktualisiere die Seite.",409);
    const day:Day = stored?.day === today ? stored : {day:today,grants:[]};
    if (!action) return day;
    const next=action(day);
    if (day===next) return day;
    const saved=await store.setJSON(key,next,entry ? {onlyIfMatch:entry.etag} : {onlyIfNew:true});
    if (saved.modified) return next;
  }
  throw new DailyError("Bitte versuche es erneut.",409);
}
