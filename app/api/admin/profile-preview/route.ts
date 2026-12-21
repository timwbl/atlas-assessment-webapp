import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { openProfilePreview } from "@/lib/serverProfilePreview";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store, max-age=0", "Netlify-CDN-Cache-Control": "no-store",
  Vary: "Authorization", "X-Robots-Tag": "noindex"
};
const failure = (status: number) => NextResponse.json({ error: "Vorschau nicht verfügbar." }, { status, headers });

export async function POST(request: Request) {
  const auth = await authenticateRequest(request).catch(() => null);
  if (!auth) return failure(401);
  if (auth.profile.role !== "admin" || auth.profile.id !== auth.user.id) return failure(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      request.headers.get("sec-fetch-site") === "cross-site") return failure(400);
  const body = await request.json().catch(() => null);
  const id = body?.personId;
  if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
    || Object.keys(body).length !== 1 || id === auth.user.id) return failure(400);
  try {
    const snapshot = await openProfilePreview(auth, id);
    return snapshot ? NextResponse.json(snapshot, { headers }) : failure(404);
  } catch {
    return failure(503);
  }
}
