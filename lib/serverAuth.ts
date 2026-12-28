import {psychologyUser} from "./studyArea";
import {isProtectedAltfragenCatalog} from "./altfragenCatalog";
import {isEkpSelfTest} from "./ekpAltfragen";
import type { Assessment } from "./types";
import { isAltfragenBlock } from "./altfragenBlock";

type CloudUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
};

type CloudProfile = {
  id: string;
  email: string;
  display_name: string | null;
  role: "student" | "admin";
  close_circle: boolean;
  atlas_plus_free: boolean;
};

type AltfragenRequestRow = {
  status: "pending" | "approved" | "denied";
};

export type AuthenticatedRequest = {
  token: string;
  user: CloudUser;
  profile: CloudProfile;
};

export async function authenticateRequest(request: Request): Promise<AuthenticatedRequest | null> {
  const identity = await verifyIdentity(request);
  return identity && loadProfile(identity);
}

// Protected indexes must distinguish a rejected session from an outage.
// Keep the existing fail-closed contract for other consumers.
function rejected(error:unknown, strict:boolean) {
  if (strict && (!isRecord(error) || (error.status !== 401 && error.status !== 403))) throw error;
  return null;
}

export async function authenticatePsychology(request:Request) {
  const identity = await verifyIdentity(request, false, true);
  if (!identity?.user.email_confirmed_at) return null;
  const auth = await loadProfile(identity);
  return auth && (psychologyUser(auth.user) || auth.profile.role === "admin") ? auth : null;
}

export async function medicineIdentity(request:Request) {
  return !!(await verifyIdentity(request));
}

async function verifyIdentity(request: Request, strict=false, allowPsychology=false) {
  const token = bearerToken(request);
  if (!token) return null;

  const user = await supabaseAuthRequest<CloudUser>("user", token).catch(error => rejected(error, strict));
  return user?.id && (allowPsychology || !psychologyUser(user)) ? { user, token } : null;
}

async function loadProfile({user,token}: Pick<AuthenticatedRequest,"user"|"token">, strict=false) {
  const profiles = await supabaseServerRestRequest<CloudProfile[]>(
    `profiles?select=id,email,display_name,role,close_circle,atlas_plus_free&id=eq.${encodeURIComponent(user.id)}&limit=1`,
    token, { signal: AbortSignal.timeout(8_000) }
  ).catch(error => rejected(error, strict) ?? []);
  const profile = profiles[0];
  if (!profile || profile.id !== user.id) return null;

  return { token, user, profile };
}

// Overlap independent reads only after verifying the identity. The profile
// must still exist before the caller can receive any data.
export async function authenticateWithRead<T>(request: Request, read: () => Promise<T>) {
  const identity = await verifyIdentity(request);
  if (!identity) return null;
  const [auth, data] = await Promise.all([loadProfile(identity), read()]);
  return auth ? { auth, data } : null;
}

export async function canExportAssessment(auth: AuthenticatedRequest, assessment: Assessment): Promise<boolean> {
  if (isEkpSelfTest(assessment.id))return true;
  if (!isProtectedAltfragenCatalog(assessment.id) && !isAltfragenBlock(assessment.block)) return true;
  return canAccessAltfragen(auth);
}

export async function canAccessAltfragen(auth: AuthenticatedRequest): Promise<boolean> {
  if (auth.profile.role === "admin") return true;
  return approved(auth).catch(() => false);
}

async function approved({user, token}: Pick<AuthenticatedRequest, "user" | "token">) {
  const rows = await supabaseServerRestRequest<AltfragenRequestRow[]>(
    `altfragen_access_requests?select=status&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
    token, { signal: AbortSignal.timeout(8_000) }
  );
  if (!Array.isArray(rows) || (rows.length && !["approved", "pending", "denied"].includes(rows[0]?.status)))
    throw new Error("Ungültige Freigabe");
  return rows[0]?.status === "approved";
}

// No protected storage access before both identity and permission are verified.
// A failed lookup is different from a verified refusal for the score denominator.
export async function authenticateAltfragen(request: Request) {
  const identity = await verifyIdentity(request, true);
  if (!identity) return null;
  const permission = approved(identity).catch(() => null);
  const auth = await loadProfile(identity, true);
  if (!auth) return null;
  const access = auth.profile.role === "admin" || await permission;
  if (access === null) throw new Error("Freigabe nicht verfügbar");
  return { auth, access };
}

function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || "";
}

async function supabaseAuthRequest<T>(path: string, token: string): Promise<T> {
  const config = supabaseConfig();
  const response = await fetch(`${config.url}/auth/v1/${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`
    }
  });
  return parseResponse<T>(response);
}

export async function supabaseServerRestRequest<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const config = supabaseConfig();
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  });
  return parseResponse<T>(response);
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text || null;
  }
  if (!response.ok) {
    const record = isRecord(data) ? data : {};
    const message = [
      record.message,
      record.msg,
      record.error_description,
      record.error,
      typeof data === "string" ? data : ""
    ].find((value): value is string => typeof value === "string" && !!value.trim());
    throw Object.assign(new Error(message || `HTTP ${response.status}`), {
      code: record.code,
      status: response.status
    });
  }
  return data as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function supabaseConfig(): { url: string; anonKey: string } {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  const url = normalizeSupabaseUrl(rawUrl);
  if (!url || !anonKey) throw new Error("Supabase ist nicht konfiguriert.");
  return { url, anonKey };
}

function normalizeSupabaseUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    const dashboardProject = parsed.pathname.match(/\/project\/([^/]+)/);
    if (parsed.hostname === "supabase.com" && dashboardProject?.[1]) {
      return `https://${dashboardProject[1]}.supabase.co`;
    }
    return parsed.origin.replace(/\/$/, "");
  } catch {
    return rawUrl
      .replace(/\/auth\/v1\/?$/i, "")
      .replace(/\/rest\/v1\/?$/i, "")
      .replace(/\/$/, "");
  }
}
