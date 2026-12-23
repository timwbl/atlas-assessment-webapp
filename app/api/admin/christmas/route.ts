import { authenticateRequest } from "@/lib/serverAuth";
import { adminSaleStatus, campaign } from "@/lib/christmasBilling";
import { billingMode } from "@/lib/semesterBilling";

export async function GET(request: Request) {
  const headers = {"Cache-Control":"private, no-store"};
  try {
    const auth = await authenticateRequest(request);
    if (auth?.profile.role !== "admin" || auth.profile.id!==auth.user.id) return new Response(null,{status:403,headers});
    if (billingMode()==="off") return new Response(null,{status:404,headers});
    const stats = await campaign<{sold:number;remaining:number} | null>("admin",auth.user.id);
    if (!stats) return new Response(null,{status:403,headers});
    return Response.json({...stats,test:billingMode()==="test",status:await adminSaleStatus(stats)},{headers});
  } catch { return new Response(null,{status:503,headers}); }
}
