import { READINESS_POINTS, type examInsights } from "./examInsights";
import { readinessScore } from "./readinessScore";
import { getStoredSession, shouldRememberSession } from "./supabaseClient";

type Insights = ReturnType<typeof examInsights>;
type Source = Pick<Insights["sources"]["practice"],"index"|"seen"|"total">;
export type ReadinessOverview = Pick<Insights,"index"|"split"|"points"> & {
  totals: Pick<Insights["totals"],"total"|"seen">;
  sources: {past:Source; practice:Source};
  self: {total:number};
  first?: Insights["first"];
  last?: Insights["last"];
};

// Only display aggregates, never catalogues, answer IDs or recommendations.
// The key is tied to the signed-in account and its session persistence choice.
function storageFor(owner:string) {
  if (!owner || getStoredSession()?.user.id !== owner) return null;
  return shouldRememberSession() ? window.localStorage : window.sessionStorage;
}
function key(owner:string) { return "atlas:readiness:v5:"+owner; }
function score(n:number) { return Number.isInteger(n) && n>=1 && n<=100; }
function count(n:number) { return Number.isSafeInteger(n) && n>=0; }
function source({index,seen,total}:Source):Source { return {index,seen,total}; }
export function overview({index,split,totals,sources,self,points,first:initial,last}:ReadinessOverview):ReadinessOverview {
  const {total,seen}=totals;
  const {coverage,latest,first}=points;
  return {index,split,totals:{total,seen},self:{total:self.total},points:{coverage,latest,first},
    sources:{past:source(sources.past),practice:source(sources.practice)},
    ...(initial && last ? {first:{known:initial.known,correct:initial.correct},last:{known:last.known,correct:last.correct}} : {})};
}
function valid(data: ReadinessOverview) {
  const {index,split,totals:t,sources:{past,practice},self,points}=data;
  const {coverage,latest,first}=points;
  return score(index) && Object.values(t).every(count) && t.total>0 && t.seen<=t.total &&
    [coverage,latest,first].every(Number.isFinite) &&
    coverage>=0 && coverage<=READINESS_POINTS.coverage &&
    latest>=0 && latest<=READINESS_POINTS.latest &&
    first>=0 && first<=READINESS_POINTS.first &&
    index===readinessScore(coverage+latest+first) &&
    count(self.total) && self.total<=practice.total &&
    [data.first,data.last].every(s=>!s || (count(s.known) && count(s.correct) && s.correct<=s.known && s.known<=t.seen)) &&
    split===(past.total>0 && practice.total>0) &&
    [past,practice].every(s=>score(s.index) && count(s.seen) && count(s.total) && s.seen<=s.total) &&
    t.total===past.total+practice.total && t.seen===past.seen+practice.seen;
}
function read(store:Storage, owner:string) {
  try {
    const raw=JSON.parse(store.getItem(key(owner)) || "{}");
    if (raw && typeof raw==="object" && !Array.isArray(raw)) return raw;
  } catch { /* Ignore an incomplete write. */ }
  return {};
}
export function lastReadiness(owner:string, scope:string):ReadinessOverview | null {
  try {
    const store=storageFor(owner);
    const item=store && read(store,owner)[scope];
    if (item) {
      const data=overview(item);
      if (valid(data)) return data;
    }
  } catch { /* No preview on a shared or storage-restricted device. */ }
  return null;
}
export function saveReadiness(owner:string,scope:string,data:ReadinessOverview | null) {
  try {
    const store=storageFor(owner);
    if (!store || !scope) return;
    const saved=read(store,owner);
    if (data) {
      const item=overview(data);
      if (!valid(item) || JSON.stringify(saved[scope])===JSON.stringify(item)) return;
      saved[scope]=item;
    } else {
      if (!(scope in saved)) return;
      delete saved[scope];
    }
    store.setItem(key(owner),JSON.stringify(saved));
  } catch { /* A full cache must never interrupt the actual save. */ }
}
export function clearReadiness() {
  try {
    const owner=getStoredSession()?.user.id;
    if (owner) {
      window.localStorage.removeItem(key(owner));
      window.sessionStorage.removeItem(key(owner));
    }
  } catch { /* Best effort when storage is blocked. */ }
}
