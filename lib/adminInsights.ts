"use client";

import type { Views, Parameters, Filters } from "./activity/reports";
import { ensureSession, getStoredSession, restRequest, SupabaseRequestError } from "./supabaseClient";

export const PEOPLE_PAGE_SIZE = 25;

export type AdminOverview = {
  accounts: number;
  activeWeek: number;
  newWeek: number;
  unconfirmed: number;
  pendingRequests: number;
  pendingReviews: number;
};

export type AdminPerson = {
  id: string;
  displayName: string;
  email: string;
  role: "student" | "admin";
  studyYear: number | null;
  closeCircle: boolean;
  freePlus: boolean;
  supporter: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  lastActive?: string | null;
  started?: number | null;
  daysActive?: number | null;
  testAccount?: boolean;
  emailConfirmedAt: string | null;
};

export type AdminPersonDetail = AdminPerson & {
  hasPassword: boolean;
  providers: string[];
  noticeConfirmed: boolean;
  altfragenStatus: "pending" | "approved" | "denied" | null;
  altfragenUpdatedAt: string | null;
  semesterOrders: Array<{ semester: string; status: "pending" | "paid" | "refunded" }>;
  learning: {
    catalogs: number;
    attempts: number;
    seen: number;
    activeSessions: number;
    lastSyncAt: string | null;
    recent: Array<{
      assessmentId: string;
      attempts: number;
      seen: number;
      lastAttemptAt: string | null;
      lastScore: number | null;
      bestScore: number | null;
      updatedAt: string;
    }>;
  };
};

export type AdminPeopleFilters = {
  query: string;
  role: string;
  year: string;
  circle: string;
  confirmation: string;
  sort: string;
  page: number;
};

type PeoplePage = { total: number; people: AdminPerson[] };

export class AdminAccessError extends Error {}

async function readInsights<T>(path: string, params: Record<string, unknown>, signal: AbortSignal): Promise<T> {
  const session = await ensureSession();
  if (!session) throw new AdminAccessError("Melde dich mit einem ATLAS-Admin-Konto an, um Kontodaten zu sehen.");

  try {
    const data = await restRequest<T>(`rpc/${path}`, {
      method: "POST",
      body: JSON.stringify(params),
      cache: "no-store",
      signal: typeof AbortSignal.any === "function" ? AbortSignal.any([signal,AbortSignal.timeout(20000)]) : signal
    }, session.access_token);
    if (session.user.id !== getStoredSession()?.user.id) throw new AdminAccessError("Das Konto wurde gewechselt.");
    return data;
  } catch (error) {
    if (signal.aborted || error instanceof AdminAccessError) throw error;
    if (error instanceof SupabaseRequestError && [401, 403].includes(error.status)) {
      throw new AdminAccessError("Diese Daten sind für ATLAS-Admin-Konten verfügbar.");
    }
    throw new Error("Die Verwaltungsdaten konnten gerade nicht geladen werden.");
  }
}

export function readAdminOverview(signal: AbortSignal): Promise<AdminOverview> {
  return readInsights("atlas_admin_overview", {}, signal);
}

export async function readAdminPeople(filters: AdminPeopleFilters, signal: AbortSignal, window?: Filters): Promise<PeoplePage> {
  const args = {
    search_term: filters.query,
    role_filter: filters.role,
    year_filter: filters.year,
    circle_filter: filters.circle,
    confirmation_filter: filters.confirmation,
    sort_by: filters.sort,
    page_index: filters.page
  };
  if (window) {
    try {
      return await readInsights<PeoplePage>("atlas_activity_directory", { ...args, filters: window }, signal);
    } catch (error) {
      if (signal.aborted || error instanceof AdminAccessError || ["lastActive","daysActive","started"].includes(filters.sort)) throw error;
      // Keep legacy account management available if reporting has not yet been installed.
    }
  }
  return readInsights("atlas_admin_people", args, signal);
}

export function readAdminPerson(id: string, signal: AbortSignal): Promise<AdminPersonDetail | null> {
  return readInsights("atlas_admin_person", { person_id: id }, signal);
}

export type DownloadHistory = {
  total: number;
  pageSize: number;
  events: Array<{
    id: string;
    title: string;
    fileName: string;
    version: string | null;
    at: string;
    name: string | null;
    email: string | null;
  }>;
};

export function readDownloadHistory(personId: string | null, search: string, page: number, signal: AbortSignal) {
  return readInsights<DownloadHistory>("atlas_download_history", {
    person_id: personId, search_term: search, page_index: page
  }, signal);
}

export function readActivity<K extends keyof Views>(view: K, params: Parameters, signal: AbortSignal) {
  return readInsights<Views[K]>("atlas_admin_activity", { view_name: view, params }, signal);
}

export function setActivityTestAccount(id: string, enabled: boolean) {
  return readInsights<void>("atlas_activity_test_account", { person_id: id, enabled }, new AbortController().signal);
}
