import { authenticatePsychology } from "@/lib/serverAuth";
import { psychologyAction } from "@/lib/psychology";
import { Failure } from "@/lib/editorial/storage";

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });

export async function POST(request: Request) {
  try {
    const auth = await authenticatePsychology(request);
    if (!auth) return reply({ error: "Seite nicht gefunden." }, 404);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return reply({ error: "Eingabe ungültig." }, 400);
    return reply(await psychologyAction(auth.profile.role === "admin", body));
  } catch (e) {
    if (e instanceof Failure) return reply({ error: e.message }, e.status);
    return reply({ error: "Die Übungen konnten nicht geladen werden. Bitte versuche es erneut." }, 503);
  }
}
