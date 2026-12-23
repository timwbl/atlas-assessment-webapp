import { authenticateRequest } from "@/lib/serverAuth";
import { billingMode } from "@/lib/semesterBilling";
import { BillingProblem, checkoutOrigin, requiredMode } from "@/lib/stripeSemesterCheckout";
import { campaign, checkoutDeal, dealStatus, released } from "@/lib/christmasBilling";

const send = (body: unknown,status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const uuid = (v: unknown): v is string => typeof v==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);

async function handle(request: Request) {
  try {
    if (billingMode()==="off") return send({},404);
    const auth = await authenticateRequest(request);
    if (!auth) return send({},401);
    if (request.method==="GET") return send(await dealStatus(auth));
    if (request.headers.get("origin") !== checkoutOrigin(requiredMode().livemode)) return send({},403);
    const body = await request.json().catch(()=>null);
    const id = auth.user.id;
    if (body?.action==="cancel" && uuid(body.attempt)) return send(await dealStatus(auth,body.attempt));
    if (!released()) return send({},404);
    if (body?.action==="checkout") return send({url:await checkoutDeal(auth,body)});
    if (body?.action==="claim") {
      if (!(await dealStatus(auth)).automatic) return send({lease:null});
      return send({lease:await campaign("claim",id)});
    }
    if ((body?.action==="seen" || body?.action==="yield") && uuid(body.lease)) {
      return send({ok:await campaign(body.action,id,{lease:body.lease})});
    }
    return send({},400);
  } catch (e) {
    return e instanceof BillingProblem ? send({error:e.message},e.status) : send({},503);
  }
}
export { handle as GET, handle as POST };
