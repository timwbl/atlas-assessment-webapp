import { redirect, notFound } from "next/navigation";
import { blockPoolId, practiceHref, practiceScope } from "@/lib/practicePool";
import { normalizedBlockId } from "@/lib/studyProgram";

// Preserve saved links, including the original 15/20/35-question checks.
export default async function BlockFastQuizPage({params,searchParams}:{
  params:Promise<{blockId:string}>;
  searchParams:Promise<{mode?:string;start?:string;resume?:string}>;
}) {
  const {blockId}=await params;
  const query=await searchParams;
  const id=blockPoolId(normalizedBlockId(blockId)||"");
  if (!practiceScope(id)) notFound();
  const base=practiceHref(id);
  if(query.resume==="1") redirect(base+"?resume=1");
  const limit=query.mode==="readiness" ? 35 : query.mode==="weakness" ? 20 : 15;
  const kind=query.mode==="weakness" ? "weak" : "adaptive";
  redirect(base+`?limit=${limit}`+(query.start==="1" ? `&quick=${kind}&mode=${limit===35?"exam":"training"}` : ""));
}
