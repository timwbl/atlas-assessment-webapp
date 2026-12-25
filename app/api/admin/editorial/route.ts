import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/adminSession";
import { billingMode, plusActive, academicSemester } from "@/lib/semesterBilling";
import { authenticateRequest, supabaseServerRestRequest } from "@/lib/serverAuth";
import { Failure, fixture, enabled } from "@/lib/editorial/storage";
import { identity } from "@/lib/editorial/model";
import { handle } from "@/lib/editorial/actions";
export const dynamic = "force-dynamic";
const response = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" },
  });

// During a staggered release only a missing RPC may use the existing RLS-protected
// request table. Permission failures, timeouts and validation errors never retry a write.
async function existingDecision(params: Record<string, unknown>, token: string) {
  const { id, status, expected } = params;
  if (
    params.legacy !== true || typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) ||
    typeof status !== "string" || !["pending", "approved", "denied"].includes(status) ||
    typeof expected !== "string" || !Number.isFinite(Date.parse(expected)) || expected.length > 40
  ) throw new Failure("Bitte die Anfrage neu laden und den Entscheid nochmals prüfen.", 409);
  const rows = await supabaseServerRestRequest<{ id: string }[]>(
    `altfragen_access_requests?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(expected)}&select=id`,
    token,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
    },
  );
  if (rows.length !== 1 || rows[0].id !== id)
    throw new Failure("Die Anfrage hat sich geändert. Bitte den aktuellen Stand laden.", 409);
  return response({ updated: true, legacy: true });
}

export async function POST(req: NextRequest) {
  if (!verifyAdminSessionToken(req.cookies.get(ADMIN_SESSION_COOKIE)?.value))
    return response({ error: "Admin-Sitzung abgelaufen. Erneut anmelden und wiederholen." }, 401);
  const auth = await authenticateRequest(req);
  if (auth?.profile.role !== "admin") return response({ error: "Admin-Konto erforderlich." }, 403);
  if (Number(req.headers.get("content-length")) > 5500000)
    return response({ error: "Entwurf zu gross. Bilder verkleinern." }, 413);
  try {
    const c = await req.json();
    if (c.op === "system")
      return response({
        enabled: enabled(),
        fixture: fixture(),
        billing: billingMode(),
        plus: plusActive(),
        semester: academicSemester().id,
        at: new Date().toISOString(),
      });
    if (c.op === "operations") {
      if (!enabled()) throw new Failure("Nur Lesezugriff. Redaktionsmodul noch nicht eingerichtet.", 503);
      if (
        ![
          "comments",
          "link",
          "decisions",
          "decide",
          "orders",
          "links",
          "versions",
          "restore",
          "plan",
          "cancel",
        ].includes(c.task)
      )
        throw new Failure("Unbekannter Auftrag.");
      try {
        if (c.task === "link" && c.params?.question)
          await handle(
            { ...c, op: "detail", key: identity(c.params.id, c.params.question) },
            auth.user.id,
            auth.token,
          );
        return response(
          await supabaseServerRestRequest("rpc/atlas_editorial_operations", auth.token, {
            method: "POST",
            body: JSON.stringify({ task: c.task, params: c.params || {} }),
          }),
        );
      } catch (err) {
        const failure = err as { status?: number; code?: string };
        if (failure.status === 404 && failure.code === "PGRST202" &&
            err instanceof Error && err.message.includes("atlas_editorial_operations")) {
          if (c.task === "decisions") return response({ legacy: true });
          if (c.task === "decide") return await existingDecision(c.params || {}, auth.token);
          throw new Failure("Für diese Funktion fehlt noch die Datenbankerweiterung der Redaktion.", 503);
        }
        const conflict = /conflict|plan exists/i.test((err as Error).message);
        throw new Failure(
          conflict
            ? "Konflikt. Bitte den aktuellen Stand laden."
            : "Betriebsdaten nicht verfügbar. Einrichtung und Angaben prüfen.",
          conflict ? 409 : 503,
        );
      }
    }
    return response(
      await handle(
        c,
        auth.user.id,
        auth.token,
        fixture() && ["1", "3"].includes(req.headers.get("x-fixture-scale") || "")
          ? Number(req.headers.get("x-fixture-scale"))
          : 0,
      ),
    );
  } catch (e) {
    if (e instanceof Failure) return response({ error: e.message }, e.status);
    if (fixture()) console.error(e instanceof Error ? e.message : "Testfehler");
    return response({ error: "Redaktionsdaten nicht verfügbar. Eingabe behalten und erneut versuchen." }, 503);
  }
}
