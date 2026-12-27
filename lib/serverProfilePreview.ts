import "server-only";
import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { createClient } from "@supabase/supabase-js";
import type { AdminPersonDetail } from "./adminInsights";
import { summarizeAssessment } from "./assessmentSummary";
import { brandVariant } from "./brandAssets";
import { currentQuestionStats } from "./currentQuestionStats";
import { EKP_CATALOGS, isEkpSelfTest } from "./ekpAltfragen";
import { examInsights } from "./examInsights";
import { profileExams, profileTerm } from "./examSemester";
import { isHeartProfile } from "./heartProfile";
import { isLegacyMc1Series, isYearOneCatalog, mc1Destination } from "./mc1Altfragen";
import { PREVIEW_LIFETIME_MS, type ProfilePreview } from "./profilePreview";
import { overview } from "./readinessPreview";
import { academicSemester, plusActive } from "./semesterBilling";
import { loadAssessmentSummaries } from "./serverAssessments";
import { supabaseConfig, supabaseServerRestRequest, type AuthenticatedRequest } from "./serverAuth";
import { loadEkpAssessment } from "./serverEkpAltfragen";
import { loadManagedCatalogs } from "./serverManagedAltfragen";
import { loadStudyCatalogs } from "./serverMc1Altfragen";
import {
  examLabel, isAltfragenValue, isThreeDContent, matchesStudyProfile, normalizeStudySettings,
  retiredSimulationExam, type UserStudySettings
} from "./studyProgram";
import type { AssessmentProgress, RecentResponse } from "./types";

const retention = 30 * 86_400_000;
async function logOpening(actorId: string, targetId: string, openedAt: number) {
  const store = getStore({ name: "atlas-profile-preview-audit", consistency: "strong", region: "eu-central-1" });
  const result = await store.setJSON("opens/" + openedAt + "-" + randomUUID(), { actorId, targetId, openedAt }, { onlyIfNew: true });
  if (!result.modified) throw new Error("Audit failed");
  const { blobs } = await store.list({ prefix: "opens/" });
  const expired = blobs.filter(({ key }) => {
    const timestamp = /^opens\/(\d{13})-/.exec(key)?.[1];
    return timestamp && Number(timestamp) < openedAt - retention;
  });
  for (let i = 0; i < expired.length; i += 10) {
    await Promise.all(expired.slice(i, i + 10).map(({ key }) => store.delete(key)));
  }
}

// Study selections live in Auth metadata. Only return the four normalized study fields.
// Never use metadata as authority for access, identity or billing.
async function studySelection(id: string) {
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!key) return null;
  const client = createClient(supabaseConfig().url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000) }) }
  });
  const { data, error } = await client.auth.admin.getUserById(id);
  if (error || data.user?.id !== id) return null;
  const selection = data.user.user_metadata?.atlas_study_settings;
  if (!selection) return null;
  return normalizeStudySettings(selection);
}

type StatsRow = {
  assessment_id: string;
  stats: AssessmentProgress["questionStats"] | null;
  recent: RecentResponse[] | null;
  last: string | null;
  opened: string | null;
};

// No attempts, selected options, session bodies, journal, or history payloads.
async function progressRows(id: string, token: string, count: number) {
  const query = new URLSearchParams({
    select: "assessment_id,stats:progress->questionStats,recent:progress->recentResponses,last:progress->>lastAttemptAt,opened:progress->activeSession->>lastOpenedAt",
    user_id: "eq." + id, order: "assessment_id.asc"
  });
  const rows = await supabaseServerRestRequest<StatsRow[]>("user_progress?" + query, token);
  if (rows.length !== count) throw new Error("Incomplete progress snapshot");
  return rows;
}

async function catalogsFor(settings: UserStudySettings, pastAccess: boolean) {
  const term = profileTerm(settings);
  const family = term?.year === "year1" ? "year1" : term?.year === "year2" && term.semester === "hs" ? "mc1" : null;
  const [base, extra, ekp] = await Promise.all([
    loadAssessmentSummaries(),
    !pastAccess ? [] : family ? loadStudyCatalogs(family) : term?.id === "year2-fs" || term?.year === "year3"
      ? loadManagedCatalogs(term.year, term.semester === "hs" ? "eMC1" : "eMC2") : [],
    term?.year === "year4"
      ? Promise.all(EKP_CATALOGS.filter(c => pastAccess || isEkpSelfTest(c.id)).map(c => loadEkpAssessment(c.id)))
      : []
  ]);
  const practice = base.flatMap(({ assessment: c }) =>
    c && !isYearOneCatalog(c.id) && !retiredSimulationExam(c.id) && !isAltfragenValue(c.block) ? [c] : []);
  if (!practice.length || ekp.some(c => !c) || (pastAccess && family && !extra.length)) {
    throw new Error("Incomplete catalogue");
  }
  return [...practice, ...extra.map(summarizeAssessment), ...ekp.flatMap(c => c ? [summarizeAssessment(c)] : [])]
    .filter(c => c.active !== false && !isThreeDContent(c));
}

function learningView(rows: StatsRow[], catalogs: Awaited<ReturnType<typeof catalogsFor>>, settings: UserStudySettings) {
  const all: Record<string, AssessmentProgress> = Object.create(null);
  function progress(id: string) {
    return all[id] ??= { assessmentId: id, attempts: [], errorTags: {}, bestScore: 0, lastScore: null,
      questionStats: Object.create(null), recentResponses: [] } as AssessmentProgress;
  }
  for (const row of rows) {
    const item = progress(row.assessment_id);
    Object.assign(item.questionStats, row.stats);
    item.recentResponses = row.recent ?? [];
  }
  for (const row of rows.filter(r => isLegacyMc1Series(r.assessment_id))) {
    for (const [key, stat] of Object.entries(row.stats ?? {})) {
      const destination = mc1Destination(key);
      if (destination && key.startsWith(row.assessment_id + "_")) progress(destination).questionStats[key] ??= stat;
    }
    for (const item of row.recent ?? []) {
      const destination = mc1Destination(item.questionId);
      if (destination && item.questionId.startsWith(row.assessment_id + "_")) progress(destination).recentResponses?.push(item);
    }
  }
  const term = profileTerm(settings);
  const exams = term ? profileExams(term, settings).map(exam => ({
    name: examLabel(exam), data: overview(examInsights(catalogs, all, term.year, exam))
  })) : [];
  const byId = new Map(rows.map(row => [row.assessment_id, row]));
  const available = catalogs.filter(c => matchesStudyProfile(c, settings));
  let wrong = 0, marked = 0, active = 0;
  const recent = available.flatMap(c => {
    const row = byId.get(c.id);
    if (!row) return [];
    const stats = currentQuestionStats(c.questionIds, all[c.id]);
    wrong += stats.filter(s => s.lastCorrect === false).length;
    marked += stats.filter(s => s.markedForReview === true).length;
    if (row.opened) active++;
    const seen = stats.filter(s => s.seen > 0).length;
    const time = Math.max(Date.parse(row.opened || "") || 0, Date.parse(row.last || "") || 0);
    return seen || time ? [{ title: c.lectureCode + " · " + c.title, seen, total: c.questionCount, open: !!row.opened, time }] : [];
  }).sort((a, b) => b.time - a.time).slice(0, 5).map(({ title, seen, total, open }) => ({ title, seen, total, open }));
  return { exams, available: available.length, wrong, marked, active, recent };
}

export async function openProfilePreview(auth: AuthenticatedRequest, id: string): Promise<ProfilePreview | null> {
  if (auth.profile.role !== "admin" || auth.profile.id !== auth.user.id || auth.user.id === id) return null;
  const openedAt = Date.now();
  await logOpening(auth.user.id, id, openedAt);
  const person = await supabaseServerRestRequest<AdminPersonDetail | null>("rpc/atlas_admin_person",
    auth.token, { method: "POST", body: JSON.stringify({ person_id: id }) });
  if (!person || person.id !== id || person.role !== "student") return null;
  const accepted = academicSemester().acceptedIds;
  const paid = person.semesterOrders.some(o => o.status === "paid" && accepted.includes(o.semester));
  const access = person.closeCircle ? "included" : person.freePlus || (plusActive() && paid)
    ? "plus" : plusActive() ? "free" : "included";
  const pastAccess = access !== "free" && person.altfragenStatus === "approved";
  const variant = brandVariant({
    role: person.role, closeCircle: person.closeCircle, priority: person.closeCircle,
    heartBadge: isHeartProfile(id, person.role, person.closeCircle)
  }, access === "plus");
  const settings = await studySelection(id).catch(() => null);
  let learning: ProfilePreview["learning"] = null;
  if (settings) {
    const [catalogs, rows] = await Promise.all([
      catalogsFor(settings, pastAccess), progressRows(id, auth.token, person.learning.catalogs)
    ]);
    learning = learningView(rows, catalogs, settings);
  }
  return {
    targetId: id, name: person.displayName, openedAt, expiresAt: openedAt + PREVIEW_LIFETIME_MS,
    access, variant, supporter: person.supporter, pastAccess, settings, learning, lastSyncAt: person.learning.lastSyncAt
  };
}
