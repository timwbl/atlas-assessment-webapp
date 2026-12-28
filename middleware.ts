import { getSemesterAccess } from "./lib/semesterAccess";
import { plusActive, requiresSemesterAccess, semesterAccessRequired } from "./lib/semesterBilling";
import { medicineIdentity, authenticateRequest, canAccessAltfragen } from "./lib/serverAuth";
import { hasPriorityAccess, MEMBER_SESSION_COOKIE } from "./lib/memberAccess";
import { NextRequest, NextResponse } from "next/server";
import {
  MAINTENANCE_COOKIE,
  getMaintenanceStatus,
  maintenanceAccessToken,
  maintenanceConfigured,
  maintenanceEnabled
} from "./lib/maintenance";

const PUBLIC_MAINTENANCE_PATHS = new Set(["/datenschutz", "/nutzungsbedingungen", "/maintenance", "/auth/confirm", "/auth/callback", "/auth/reset-password"]);
const ADMIN_SESSION_COOKIE = "atlas-admin-session";

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if((process.env.ATLAS_EDITORIAL==="1"||process.env.ATLAS_EDITORIAL_FIXTURE==="local-only")&&pathname.startsWith("/assessments/")&&pathname.toLowerCase().endsWith(".json")){
    return new NextResponse(null,{status:404,headers:{"Cache-Control":"private, no-store"}});
  }
  if (isMaintenanceBypassPath(pathname)) return NextResponse.next();
  if (await hasValidAdminSession(request)) return semesterAccessResponse(request);

  const status = await getMaintenanceStatus();
  if (!status.enabled) return semesterAccessResponse(request);

  const memberToken = request.cookies.get(MEMBER_SESSION_COOKIE)?.value;
  if (memberToken) {
    const auth = await authenticateRequest(new Request(request.url, {
      headers: { Authorization: `Bearer ${memberToken}` }
    })).catch(() => null);
    if (hasPriorityAccess(auth?.profile)) return semesterAccessResponse(request);
  }

  // The legacy ENV mode keeps its optional beta-cookie bypass. The global
  // database toggle blocks public content unless account priority was verified.
  if (status.source === "environment" && maintenanceEnabled() && maintenanceConfigured()) {
    const expected = await maintenanceAccessToken();
    const received = request.cookies.get(MAINTENANCE_COOKIE)?.value || "";
    if (received && received === expected) return semesterAccessResponse(request);
  }

  return maintenanceRedirect(request);
}

function isMaintenanceBypassPath(pathname: string): boolean {
  return PUBLIC_MAINTENANCE_PATHS.has(pathname)
    || pathname === "/robots.txt"
    || pathname === "/sitemap.xml"
    || pathname.startsWith("/admin")
    || pathname.startsWith("/api/admin")
    || pathname.startsWith("/api/maintenance")
    || pathname.startsWith("/api/billing/");
}

async function semesterAccessResponse(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  // Psychology PDFs have their own account and publication check in the route.
  if (/^\/api\/assessments\/psy_[a-z0-9_-]+\/export\/(questions|solutions|review)-pdf$/.test(pathname))
    return NextResponse.next();
  const catalog = pathname === "/api/assessments" || pathname.startsWith("/api/assessments/") ||
    (pathname.startsWith("/assessments/") && pathname.toLowerCase().endsWith(".json"));
  const gated = semesterAccessRequired() && requiresSemesterAccess(pathname);
  if (catalog && (!gated || pathname.endsWith("/summaries") || pathname.endsWith("/counts"))) {
    const cookie = request.cookies.get(MEMBER_SESSION_COOKIE)?.value;
    const authorization = request.headers.get("authorization") || (cookie ? "Bearer " + cookie : "");
    const verified = authorization && await medicineIdentity(new Request(request.url,{headers:{Authorization:authorization}}));
    if (!verified && (authorization || !await hasValidAdminSession(request)))
      return new NextResponse(null,{status:401,headers:{"Cache-Control":"private, no-store"}});
    return NextResponse.next({headers:{"Cache-Control":"private, no-store"}});
  }
  if (!gated) return NextResponse.next();

  const headers = { "Cache-Control": "private, no-store" };
  const daily = plusActive();
  if (daily) {
    // Navigation, login, settings and the catalogue index stay open. Only the dedicated
    // daily-round route returns questions to free accounts.
    const raw = pathname.startsWith("/assessments/") && pathname.toLowerCase().endsWith(".json");
    if ((!pathname.startsWith("/api/") && !raw) || pathname === "/api/assessments/summaries" ||
        pathname === "/api/assessments/ekp-summary" || pathname === "/api/assessments/counts") return NextResponse.next();
  }
  const token = request.cookies.get(MEMBER_SESSION_COOKIE)?.value;
  const authorization = request.headers.get("authorization") || (token ? `Bearer ${token}` : "");
  try {
    const auth = await authenticateRequest(new Request(request.url, { headers: { Authorization: authorization } }));
    if (auth && await getSemesterAccess(auth) !== "payment_required") {
      if (!daily || hasPriorityAccess(auth.profile)) return NextResponse.next({headers});
      // The application form must work before a personal approval exists.
      if (pathname === "/api/altfragen/requests" && request.method === "POST")
        return NextResponse.next({headers});
      const approved = await canAccessAltfragen(auth);
      if ((pathname.startsWith("/api/altfragen") || pathname.startsWith("/assessments/")) && !approved)
        return NextResponse.json({error:"Deine persönliche Altfragen-Freigabe fehlt."},{status:403,headers});
      const forwarded = new Headers(request.headers);
      forwarded.set("x-atlas-practice-only",approved ? "0" : "1");
      return NextResponse.next({headers, request:{headers:forwarded}});
    }
  } catch {
    return new NextResponse("Der ATLAS-Zugang kann gerade nicht geprüft werden.", { status: 503, headers });
  }

  if (pathname.startsWith("/api/") || pathname.startsWith("/assessments/") && pathname.endsWith(".json")) {
    return NextResponse.json({ error: "Für diesen Inhalt ist ein Semesterzugang erforderlich." }, { status: authorization ? 402 : 401, headers });
  }
  const target = request.nextUrl.clone();
  target.pathname = "/abo";
  target.search = "";
  target.searchParams.set("returnTo", `${pathname}${search}`);
  return NextResponse.redirect(target, { headers });
}

async function hasValidAdminSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value || "";
  const secret = process.env.ADMIN_SESSION_SECRET?.trim()
    || process.env.MAINTENANCE_SESSION_SECRET?.trim()
    || process.env.ATLAS_ADMIN_PASSWORD?.trim()
    || process.env.NEXT_PUBLIC_ADMIN_PASSWORD?.trim()
    || "";
  if (!token || !secret) return false;

  const [payload, signature] = token.split(".");
  const expiresAt = Number(payload);
  if (!payload || !signature || !Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const expected = base64Url(new Uint8Array(digest));
  return timingSafeTextEqual(signature, expected);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function timingSafeTextEqual(left: string, right: string): boolean {
  const maxLength = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < maxLength; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

function maintenanceRedirect(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/maintenance";
  url.search = "";
  if (request.nextUrl.pathname !== "/") {
    url.searchParams.set("returnTo", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  }
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|atlas-logo.svg|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|woff2?)$).*)"
  ]
};
