"use client";

import { ensureSession, restRequest, SupabaseRequestError } from "./supabaseClient";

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

async function readInsights<T>(path: string, params: Record<string, string | number | null>, signal: AbortSignal): Promise<T> {
  const session = await ensureSession();
  if (!session) throw new Error("Melde dich mit einem ATLAS-Admin-Konto an, um Kontodaten zu sehen.");

  try {
    return await restRequest<T>(`rpc/${path}`, {
      method: "POST",
      body: JSON.stringify(params),
      cache: "no-store",
      signal
    }, session.access_token);
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof SupabaseRequestError && [401, 403].includes(error.status)) {
      throw new Error("Diese Daten sind für ATLAS-Admin-Konten verfügbar.");
    }
    throw new Error("Die Verwaltungsdaten konnten gerade nicht geladen werden.");
  }
}

export function readAdminOverview(signal: AbortSignal): Promise<AdminOverview> {
  return readInsights("atlas_admin_overview", {}, signal);
}

export function readAdminPeople(filters: AdminPeopleFilters, signal: AbortSignal): Promise<PeoplePage> {
  return readInsights("atlas_admin_people", {
    search_term: filters.query,
    role_filter: filters.role,
    year_filter: filters.year,
    circle_filter: filters.circle,
    confirmation_filter: filters.confirmation,
    sort_by: filters.sort,
    page_index: filters.page
  }, signal);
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
