"use client";

export type CloudUser = {
  id: string;
  email?: string;
  last_sign_in_at?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
};

export type CloudSession = {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user: CloudUser;
};

const SESSION_KEY = "atlas-supabase-session-v1";
const SESSION_PERSISTENCE_KEY = "atlas-auth-remember-v1";
const PRODUCTION_SITE = "https://atlas-app.ch";
const LEGACY_SITE = "https://atlas-mc-fragen.netlify.app";

export const AUTH_SESSION_CHANGED_EVENT = "atlas-auth-session-changed";

export function isSupabaseConfigured(): boolean {
  return !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

export function getPublicSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const fallback = typeof window !== "undefined" ? window.location.origin : "";
  if (fallback === PRODUCTION_SITE || fallback === LEGACY_SITE) return PRODUCTION_SITE;
  const siteUrl = normalizePublicUrl(configured || fallback);
  return siteUrl === LEGACY_SITE ? PRODUCTION_SITE : siteUrl;
}

export function getEmailConfirmationRedirectUrl(): string {
  const siteUrl = getPublicSiteUrl();
  if (!siteUrl) throw new Error("NEXT_PUBLIC_SITE_URL ist nicht konfiguriert.");
  return `${siteUrl}/auth/confirm`;
}

function normalizeSupabaseUrl(rawUrl: string | undefined): string {
  const value = rawUrl?.trim();
  if (!value) return "";

  try {
    const parsed = new URL(value);
    const dashboardProject = parsed.pathname.match(/\/project\/([^/]+)/);
    if (parsed.hostname === "supabase.com" && dashboardProject?.[1]) {
      return `https://${dashboardProject[1]}.supabase.co`;
    }
    return parsed.origin.replace(/\/$/, "");
  } catch {
    return value
      .replace(/\/auth\/v1\/?$/i, "")
      .replace(/\/rest\/v1\/?$/i, "")
      .replace(/\/$/, "");
  }
}

function normalizePublicUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  const withProtocol = rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`;
  try {
    const parsed = new URL(withProtocol);
    return parsed.origin.replace(/\/$/, "");
  } catch {
    return withProtocol.replace(/\/$/, "");
  }
}

export function getStoredSession(): CloudSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY)
      || window.sessionStorage.getItem(SESSION_KEY);
    const parsed = JSON.parse(raw || "null") as CloudSession | null;
    return parsed?.access_token && parsed.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

export function shouldRememberSession(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(SESSION_PERSISTENCE_KEY) !== "false";
}

export function setSessionPersistence(remember: boolean): void {
  if (typeof window === "undefined") return;
  const current = getStoredSession();
  window.localStorage.setItem(SESSION_PERSISTENCE_KEY, String(remember));
  window.localStorage.removeItem(SESSION_KEY);
  window.sessionStorage.removeItem(SESSION_KEY);
  if (current) {
    const storage = remember ? window.localStorage : window.sessionStorage;
    storage.setItem(SESSION_KEY, JSON.stringify(current));
  }
}

export function saveSession(session: CloudSession | null, remember = shouldRememberSession()): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
  window.sessionStorage.removeItem(SESSION_KEY);
  if (session) {
    const storage = remember ? window.localStorage : window.sessionStorage;
    storage.setItem(SESSION_KEY, JSON.stringify(session));
  }
  window.dispatchEvent(new Event(AUTH_SESSION_CHANGED_EVENT));
}

export async function authRequest<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const config = requireConfig();
  const response = await fetch(`${config.url}/auth/v1/${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {})
    }
  });
  return parseResponse<T>(response);
}

export async function restRequest<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const config = requireConfig();
  const session = token ? null : await ensureSession();
  const bearer = token || session?.access_token;
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(init.headers || {})
    }
  });
  return parseResponse<T>(response);
}

export async function storageRequest<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const config = requireConfig();
  const session = token ? null : await ensureSession();
  const bearer = token || session?.access_token;
  const response = await fetch(`${config.url}/storage/v1/${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(init.headers || {})
    }
  });
  return parseResponse<T>(response);
}

export function publicStorageUrl(bucket: string, path: string): string {
  const config = requireConfig();
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `${config.url}/storage/v1/object/public/${bucket}/${encodedPath}`;
}

const refreshing = new Map<string, Promise<CloudSession | null>>();
export async function ensureSession(): Promise<CloudSession | null> {
  const session = getStoredSession();
  if (!session) return null;

  const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
  if (!expiresAtMs || expiresAtMs > Date.now() + 60_000) return session;
  if (!session.refresh_token) return session;
  const key=session.refresh_token;
  const pending=refreshing.get(key);
  if (pending) return pending;
  const task=refreshSession(session).finally(()=>refreshing.delete(key));
  refreshing.set(key,task);
  return task;
}

async function refreshSession(session:CloudSession) {
  try {
    const refreshed = await authRequest<AuthSessionResponse>("token?grant_type=refresh_token", {
      method: "POST",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    const current = getStoredSession();
    if (current?.user.id !== session.user.id) return null;
    if (current.refresh_token !== session.refresh_token) return current;
    const next = toCloudSession(refreshed);
    saveSession(next);
    return next;
  } catch (error) {
    const current = getStoredSession();
    if (current?.user.id !== session.user.id) return null;
    if (current.refresh_token !== session.refresh_token) return current;
    if (isInvalidSessionError(error)) {
      saveSession(null);
      return null;
    }
    return session;
  }
}

export function toCloudSession(response: AuthSessionResponse): CloudSession {
  return {
    access_token: response.access_token,
    refresh_token: response.refresh_token,
    expires_at: response.expires_at,
    user: response.user
  };
}

export type AuthSessionResponse = {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user: CloudUser;
};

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
    throw new SupabaseRequestError(message || `HTTP ${response.status}`, response.status);
  }
  return data as T;
}

export class SupabaseRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "SupabaseRequestError";
  }
}

export function isInvalidSessionError(error: unknown): boolean {
  return error instanceof SupabaseRequestError
    && [400, 401, 403].includes(error.status);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function requireConfig() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase ist noch nicht konfiguriert.");
  return config;
}
