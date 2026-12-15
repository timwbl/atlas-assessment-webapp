import { hasPriorityAccess } from "./memberAccess";
import { academicSemester, billingMode } from "./semesterBilling";
import { supabaseServerRestRequest, type AuthenticatedRequest } from "./serverAuth";

export type SemesterAccess = "included" | "granted" | "paid" | "payment_required";

export async function getSemesterAccess(auth: AuthenticatedRequest): Promise<SemesterAccess> {
  if (hasPriorityAccess(auth.profile)) return "included";
  if (auth.profile.atlas_plus_free === true) return "granted";
  const mode = billingMode();
  if (mode === "off") return "included";
  const semester = academicSemester();
  const query = new URLSearchParams({
    select: "status",
    user_id: `eq.${auth.user.id}`,
    semester_id: `in.(${semester.acceptedIds.join(",")})`,
    livemode: `eq.${mode === "live"}`,
    status: "eq.paid",
    limit: "1"
  });
  const orders = await supabaseServerRestRequest<Array<{ status: string }>>(
    `atlas_semester_orders?${query}`,
    auth.token
  );
  return orders[0]?.status === "paid" ? "paid" : "payment_required";
}
