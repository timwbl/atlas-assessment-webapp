import { legacySemesterId, studyProfileForLegacyId, type StudyYear, type UserStudySettings } from "./studyProgram";
import type { SemesterId } from "./summaryDownloads";

export type Term = { year: StudyYear | null; semester: SemesterId | "" };
export function resolveTerm(params:Pick<URLSearchParams,"get">, profile: UserStudySettings, previous?: Term):Term {
  const id=params.get("semester") || "";
  const explicit=studyProfileForLegacyId(id);
  const value=params.get("year");
  const year=value==="year1" || value==="year2" || value==="year3" || value==="year4" ? value : null;
  if (explicit && (!year || year===explicit.studyYear)) return {year:explicit.studyYear,semester:id as SemesterId};
  if (!year && previous && (previous.year==="year4" ||
      studyProfileForLegacyId(previous.semester)?.studyYear===previous.year)) return previous;
  const legacyYear = previous?.year === "year3" && !previous.semester ? previous.year : null;
  const selected=year || legacyYear || profile.studyYear;
  const semester = selected === profile.studyYear ? legacySemesterId(profile.semester, selected) : null;
  // Older third-year links and profiles only stored the year.
  return {year:selected,semester:semester || (selected==="year3" ? legacySemesterId("hs",selected)! : "")};
}

export function termQuery(term:Term) {
  const params=new URLSearchParams();
  if (term.year) params.set("year",term.year);
  if (term.semester) params.set("semester",term.semester);
  return params;
}

// Keep the selection private to the tab and account. Never turn a temporary
// semester change into a profile update or an arbitrary return URL.
export function readTab<T>(owner:string,key:string):T|undefined {
  if (!owner || typeof window==="undefined") return;
  try { return JSON.parse(sessionStorage.getItem("atlas:view:"+owner+":"+key) || "null") ?? undefined; }
  catch { return; }
}
export function writeTab(owner:string,key:string,value:unknown){
  if (!owner || typeof window==="undefined") return;
  try { sessionStorage.setItem("atlas:view:"+owner+":"+key,JSON.stringify(value)); } catch { /* URL still works. */ }
}
export function returnToLibrary(owner:string, id:string, fallback:string) {
  const info=readTab<{id:string; query:string}>(owner,"return");
  return info?.id===id && typeof info.query==="string"
    ? "/assessments?"+new URLSearchParams(info.query).toString() : fallback;
}
