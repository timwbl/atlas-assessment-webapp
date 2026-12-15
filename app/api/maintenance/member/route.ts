import { createHash } from "node:crypto";
import { billingMode, canUseSemesterCheckout, semesterAccessRequired } from "@/lib/semesterBilling";
import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { hasPriorityAccess, MEMBER_SESSION_COOKIE } from "@/lib/memberAccess";

export async function POST(request: Request) {
  const auth = await authenticateRequest(request).catch(() => null);
  const response = NextResponse.json(auth ? {
    role: auth.profile.role,
    closeCircle: auth.profile.close_circle,
    freePlus: auth.profile.atlas_plus_free === true,
    priority: hasPriorityAccess(auth.profile),
    // Presentation only. Never infer privileges from a badge, name or email.
    heartBadge: auth.profile.close_circle && auth.profile.role === "student"
      && createHash("sha256").update(auth.user.id).digest("hex") ===
        "bf50a609ef6b07263ac992be659007bf3709b978408067375fa131c6bb0bad1b"
  } : { error: "Bitte melde dich an." }, {
    status: auth ? 200 : 401,
    headers: { "Cache-Control": "no-store" }
  });
  const sessionToken = auth && (
    hasPriorityAccess(auth.profile) || semesterAccessRequired() ||
    (billingMode() === "live" && canUseSemesterCheckout(auth.user.id))
  ) ? auth.token : "";
  response.cookies.set(MEMBER_SESSION_COOKIE, sessionToken, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
    maxAge: sessionToken ? 3600 : 0
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(MEMBER_SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
