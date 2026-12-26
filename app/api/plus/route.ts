import { NextResponse } from "next/server";
import { authenticateRequest, canAccessAltfragen } from "@/lib/serverAuth";
import { getSemesterAccess } from "@/lib/semesterAccess";
import { PLUS_START, plusActive } from "@/lib/semesterBilling";
import { loadEkpAssessment } from "@/lib/serverEkpAltfragen";
import { EKP_SELF_TEST_ID, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { loadDailyCandidates } from "@/lib/serverAssessments";
import {pinSources} from "@/lib/editorial/storage";
import { DailyError, grantDay, publicDay, quota, renderGrant } from "@/lib/dailyRounds";

export const dynamic = "force-dynamic";
function reply(data:object,status=200) {
  return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store",Vary:"Authorization"}});
}
async function handle(request: Request, mutate=false) {
  if (!plusActive()) return reply({mode:"off",scheduled:plusActive(PLUS_START)});
  try {
    const auth=await authenticateRequest(request);
    if (!auth) return reply({error:"Bitte melde dich erneut an."},401);
    const access=await getSemesterAccess(auth);
    if (access==="included") return reply({mode:"included"});
    if (access==="paid" || access==="granted") return reply({mode:"plus",approved:await canAccessAltfragen(auth)});
    const id=auth.user.id;
    if (!mutate) return reply({mode:"free",...publicDay(await quota(id))});
    const body=await request.json().catch(()=>null);
    const kind=body?.kind, target=body?.target, attempt=body?.attempt;
    if (kind==="finish" && typeof target==="string") {
      const day=await quota(id,state=>state.grants.some(g=>g.id===target && !g.finished)
        ? {...state,grants:state.grants.map(g=>g.id===target ? {...g,finished:true} : g)} : state);
      return reply({mode:"free",...publicDay(day)});
    }
    if (typeof target!=="string" || !target || target.length>256) throw new DailyError("Ungültige Auswahl.");
    async function practiceBank(source:string, sources?:string[]) {
      if (isEkpSelfTest(source)) {
        const self = await loadEkpAssessment(EKP_SELF_TEST_ID);
        return self ? [self] : [];
      }
      return loadDailyCandidates(sources ? {sources} : {block:source});
    }
    if(kind==="open"){
      const grant=(await quota(id)).grants.find(g=>g.id===target);
      if(!grant) throw new DailyError("Die Runde ist nicht mehr verfügbar.",404);
      const bank=await practiceBank(grant.target,grant.refs.map(([id])=>id));
      return reply({assessment:renderGrant(grant,await pinSources(bank,grant.versions))});
    }
    if ((kind!=="practice" && kind!=="short") || typeof attempt!=="string" ||
        !/^[a-f0-9-]{36}$/i.test(attempt)) throw new DailyError("Ungültige Runde.");
    const bank=await practiceBank(target,kind==="practice" ? [target] : undefined);
    const day=await quota(id,state=>grantDay(state,bank,kind,target,attempt));
    return reply({mode:"free",...publicDay(day),id:day.grants.find(row=>row.attempt===attempt)?.id});
  } catch(error) {
    return error instanceof DailyError ? reply({error:error.message},error.status) :
      reply({error:"Der Zugang konnte nicht geprüft werden. Bitte versuche es erneut."},503);
  }
}
export async function GET(request:Request) { return handle(request); }
export async function POST(request:Request) { return handle(request,true); }
