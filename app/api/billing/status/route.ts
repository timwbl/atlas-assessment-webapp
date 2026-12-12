import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { academicSemester, billingMode, canUseSemesterCheckout, SEMESTER_PRICE_RAPPEN } from "@/lib/semesterBilling";
import { getSemesterAccess } from "@/lib/semesterAccess";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const mode = billingMode();
  if (mode === "off") return NextResponse.json({ enabled: false }, { headers });
  try {
    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers });
    if (!canUseSemesterCheckout(auth.user.id)) {
      return NextResponse.json({ enabled: false }, { headers });
    }
    const { label, accessEndsAt } = academicSemester();
    return NextResponse.json({
      enabled: true, test: mode === "test", label, accessEndsAt, priceRappen: SEMESTER_PRICE_RAPPEN,
      access: await getSemesterAccess(auth)
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Der Zugangsstatus ist vorübergehend nicht verfügbar." }, { status: 503, headers });
  }
}
