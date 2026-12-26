import { enabled } from "@/lib/editorial/storage";
import { NextResponse } from "next/server";
import { loadAssessmentFiles } from "@/lib/serverAssessments";
import { isProtectedAltfragenCatalog } from "@/lib/altfragenCatalog";
import { isAltfragenBlock } from "@/lib/altfragenBlock";

export const dynamic="force-dynamic";

export async function GET(request:Request,context:{params:Promise<{file:string}>}) {
  const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex"};
  if (enabled()) return new NextResponse(null, {status:404,headers});
  if(request.headers.get("x-atlas-practice-only")==="1")
    return NextResponse.json({error:"Die persönliche Freigabe fehlt."},{status:403,headers});
  const {file}=await context.params;
  // Only canonical active public filenames. No filesystem access by user input.
  const row=(await loadAssessmentFiles()).find(item=>item.file===file+".json");
  const item=row?.assessment;
  if(!item || isProtectedAltfragenCatalog(item.id) || isAltfragenBlock(item.block))
    return NextResponse.json({error:"Übung nicht gefunden."},{status:404,headers});
  return NextResponse.json(item,{headers});
}
