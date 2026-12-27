"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import {
  defaultStudySettings,
  normalizeStudySettings,
  semesterPeriod,
  settingsForSemester,
  studySettingsForContent,
  type StudySemester,
  type UserStudySettings
} from "@/lib/studyProgram";
import {
  getCurrentProfile,
  getCurrentUser,
  updateCurrentUserStudySettings,
  type CloudProfile
} from "@/lib/cloudProgress";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession, type CloudUser } from "@/lib/supabaseClient";
import {
  acknowledgeSemesterAnnouncement,
  getSemesterAnnouncement,
  type SemesterAnnouncement
} from "@/lib/semesterAnnouncement";

import { writeTab } from "@/lib/learningLocation";
import { APP_VERSION } from "@/lib/appVersion";
import { dismissRelease, noticeStorageKey, pendingRelease } from "@/lib/releaseNotice";
import { acknowledgeFirstYearRevision, pendingFirstYearRevision, watchFirstYearRevision } from "@/lib/firstYearRevision";

import { parseChoice } from "../companion/companionStorage";
import type { AriChoice } from "../companion/companion.types";

const SETTINGS_KEY = "atlas:user-study-settings:v1";
const ONBOARDING_DISMISSED_KEY = "atlas:user-study-onboarding-dismissed:v1";
const SEMESTER_PROMPT_KEY = "atlas:semester-prompt:v1";

type SemesterPromptState = {
  lastSemesterPromptShown?: string;
  lastConfirmedSemester?: StudySemester;
};

type StudyContextValue = {
  ariChoice?: AriChoice;
  settings: UserStudySettings;
  contentSettings: UserStudySettings;
  isAdmin: boolean;
  hydrated: boolean;
  onboardingOpen: boolean;
  profileEditorOpen: boolean;
  semesterPromptOpen: boolean;
  suggestedSemester: StudySemester | null;
  authenticated: boolean;
  profile: CloudProfile | null;
  saveStudyProfile: (next: UserStudySettings) => Promise<void>;
  releaseUser: string | null;
  dismissReleaseNotice: () => void;
  firstYearRevisionUser: string | null;
  dismissFirstYearRevision: () => void;
  semesterAnnouncement: SemesterAnnouncement | null;
  dismissSemesterAnnouncement: () => void;
  updateSettings: (next: UserStudySettings) => void;
  selectSemester: (semester: StudySemester) => void;
  setProfileEditorOpen: (open: boolean) => void;
  dismissOnboarding: () => void;
  keepCurrentSemester: () => void;
};

const UserStudyContext = createContext<StudyContextValue | null>(null);

export function UserStudyProvider({ children }: { children: ReactNode }) {
  const [ariChoice, setAriChoice] = useState<AriChoice>();
  const [settings, setSettings] = useState(() => defaultStudySettings(false));
  const [hydrated, setHydrated] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [semesterPromptOpen, setSemesterPromptOpen] = useState(false);
  const [suggestedSemester, setSuggestedSemester] = useState<StudySemester | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [profile, setProfile] = useState<CloudProfile | null>(null);
  const isAdmin = profile?.role === "admin";
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [releaseUser,setReleaseUser] = useState<string|null>(null);
  const [revisionOwner, setRevisionOwner] = useState<string | null>(null);
  const firstYearRevisionUser = revisionOwner && settings.studyYear === "year1" && revisionOwner === getStoredSession()?.user.id
    ? revisionOwner : null;
  const [semesterAnnouncement, setSemesterAnnouncement] = useState<SemesterAnnouncement | null>(null);
  const loadGeneration = useRef(0);
  const changedYearGeneration = useRef(0);
  const reconnectGeneration = useRef(0);
  const retryOwner = useRef<string | null>(null);

  const loadSettings = useCallback(async function load() {
    const generation = loadGeneration.current + 1;
    loadGeneration.current = generation;
    retryOwner.current = null;
    setOnboardingOpen(false);
    setSemesterPromptOpen(false);
    setSuggestedSemester(null);

    const guestLocal = readLocalSettings();
    const cached = getStoredSession()?.user;
    const cachedId = cached?.id;
    const previous = cached?.user_metadata?.atlas_study_settings;
    let next = cachedId && isRecord(previous) ? normalizeStudySettings(previous, false)
      : cachedId ? readLocalSettings(cachedId) : guestLocal;
    // Use the current account's semester for the preview while its profile loads.
    // Prompts and permissions still wait for the authenticated profile.
    if (generation === 1 && cachedId) setSettings(next);
    let userId: string | null = null;
    let loadedProfile: CloudProfile | null = null;
    let announcement: SemesterAnnouncement | null = null;
    let noticeUser: CloudUser | null = null;
    try {
      const identity = getCurrentUser();
      const profileRead = cached ? getCurrentProfile(cached,identity).catch(()=>null) : undefined;
      const user = await identity;
      userId = user?.id || null;
      if (user) {
        noticeUser = user;
        const accountLocal = readLocalSettings(user.id);
        const remote = normalizeStudySettings(
          user.user_metadata?.atlas_study_settings,
          false
        );
        const hasRemoteSettings = isRecord(user.user_metadata?.atlas_study_settings);
        const hasAccountLocalSettings = localSettingsExist(user.id);
        if (hasRemoteSettings) {
          next = remote;
          if (generation === loadGeneration.current && generation !== changedYearGeneration.current)
            saveLocalSettings(next, user.id);
        } else if (hasAccountLocalSettings) {
          next = accountLocal;
          void updateCurrentUserStudySettings(accountLocal).catch(() => undefined);
        } else {
          next = defaultStudySettings(false);
        }
        const profile = await (profileRead || getCurrentProfile(user).catch(() => null));
        loadedProfile = profile;
        if (profile) announcement = getSemesterAnnouncement(user, profile.close_circle, profile.atlas_plus_free);
      }
    } catch {
      // Local settings remain authoritative while offline.
    }

    if (generation !== loadGeneration.current) return;
    if (cachedId && (!noticeUser || !loadedProfile)) {
      // A timeout can finish after the browser has already emitted "online".
      if (reconnectGeneration.current === generation && getStoredSession()?.user.id === cachedId) {
        void load();
        return;
      }
      retryOwner.current = cachedId;
    }
    setSettings(next);
    setAriChoice(parseChoice(noticeUser?.user_metadata?.atlas_ari));
    setProfile(loadedProfile);
    setAuthenticated(!!userId);
    setCurrentUserId(userId);
    setReleaseUser(noticeUser ? pendingRelease(noticeUser,APP_VERSION) : null);
    setRevisionOwner(generation === changedYearGeneration.current ? null :
      pendingFirstYearRevision(noticeUser, loadedProfile, next.studyYear));
    setSemesterAnnouncement(announcement);
    setHydrated(true);

    // Guests and admins are not assigned a semester by automatic prompts.
    if (!userId || loadedProfile?.role === "admin") return;

    if (!next.studyYear && !readBoolean(onboardingDismissedKey(userId))) {
      setOnboardingOpen(true);
      return;
    }
    evaluateSemesterPrompt(next, userId, setSuggestedSemester, setSemesterPromptOpen);
  }, []);

  useEffect(() => {
    function retryAfterReconnect() {
      reconnectGeneration.current = loadGeneration.current;
      if (retryOwner.current && retryOwner.current === getStoredSession()?.user.id) void loadSettings();
    }
    function changedYear(event: StorageEvent) {
      if (!event.key?.startsWith(SETTINGS_KEY + ":")) return;
      const owner = getStoredSession()?.user.id;
      if (!owner || event.key !== settingsKey(owner)) return;
      try {
        if (JSON.parse(event.newValue || "null")?.studyYear === "year1") return;
      } catch { return; }
      // A stale profile read must not reopen this notice or acknowledge it.
      changedYearGeneration.current = loadGeneration.current;
      setRevisionOwner(current => current === owner ? null : current);
    }
    void loadSettings();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, loadSettings);
    window.addEventListener("online", retryAfterReconnect);
    window.addEventListener("storage", changedYear);
    return () => {
      reconnectGeneration.current = 0;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, loadSettings);
      window.removeEventListener("online", retryAfterReconnect);
      window.removeEventListener("storage", changedYear);
    };
  }, [loadSettings]);

  const applySettings = useCallback((nextValue: UserStudySettings) => {
    const next = normalizeStudySettings(nextValue, false);
    setSettings(next);
    saveLocalSettings(next, currentUserId);
    if (next.studyYear) {
      if (currentUserId) safeRemove(onboardingDismissedKey(currentUserId));
      setOnboardingOpen(false);
    }
    const period = semesterPeriod();
    if (currentUserId && period && next.semester && (onboardingOpen || next.semester === period.semester)) {
      saveSemesterPrompt(currentUserId, {
        lastSemesterPromptShown: period.id,
        lastConfirmedSemester: next.semester
      });
      setSemesterPromptOpen(false);
    }
    return next;
  }, [currentUserId, onboardingOpen]);

  const updateSettings = useCallback((value: UserStudySettings) => {
    void updateCurrentUserStudySettings(applySettings(value)).catch(() => undefined);
  }, [applySettings]);

  // The profile editor needs a confirmed save before clearing the draft.
  const saveStudyProfile = useCallback(async (value: UserStudySettings) => {
    const next = normalizeStudySettings(value);
    const owner = getStoredSession()?.user.id ?? null;
    if (owner !== currentUserId) throw new Error("Konto gewechselt");
    if (owner) {
      const saved = await updateCurrentUserStudySettings(next);
      if (saved?.id !== owner || getStoredSession()?.user.id !== owner) throw new Error("Konto gewechselt");
      // An explicit profile save supersedes the term picked in this tab.
      writeTab(owner, "term", null);
      if (!next.studyYear) safeSet(onboardingDismissedKey(owner), "true");
      const period = semesterPeriod();
      if (period && next.semester) {
        saveSemesterPrompt(owner, { lastSemesterPromptShown: period.id, lastConfirmedSemester: next.semester });
      }
    }
    applySettings(next);
  }, [applySettings, currentUserId]);

  const selectSemester = useCallback((semester: StudySemester) => {
    updateSettings(settingsForSemester(settings, semester, settings.studyYear || "year1"));
    const period = semesterPeriod();
    if (currentUserId && period) {
      saveSemesterPrompt(currentUserId, {
        lastSemesterPromptShown: period.id,
        lastConfirmedSemester: semester
      });
    }
    setSemesterPromptOpen(false);
  }, [currentUserId, settings, updateSettings]);

  const dismissOnboarding = useCallback(() => {
    if (currentUserId) safeSet(onboardingDismissedKey(currentUserId), "true");
    setOnboardingOpen(false);
  }, [currentUserId]);

  const keepCurrentSemester = useCallback(() => {
    const period = semesterPeriod();
    if (currentUserId && period) {
      saveSemesterPrompt(currentUserId, {
        lastSemesterPromptShown: period.id,
        lastConfirmedSemester: settings.semester || undefined
      });
    }
    setSemesterPromptOpen(false);
  }, [currentUserId, settings.semester]);

  const dismissReleaseNotice = useCallback(() => {
    if (releaseUser) dismissRelease(releaseUser);
    setReleaseUser(null);
  }, [releaseUser]);

  useEffect(() => {
    if (!releaseUser) return;
    function closeOtherTab(event:StorageEvent) {
      if (releaseUser && event.key===noticeStorageKey(releaseUser) && event.newValue==="1") setReleaseUser(null);
    }
    window.addEventListener("storage",closeOtherTab);
    return () => window.removeEventListener("storage",closeOtherTab);
  },[releaseUser]);

  const dismissFirstYearRevision = useCallback(() => {
    if (!firstYearRevisionUser) return;
    acknowledgeFirstYearRevision(firstYearRevisionUser);
    setRevisionOwner(null);
  }, [firstYearRevisionUser]);

  useEffect(() => {
    if (!currentUserId) return;
    return watchFirstYearRevision(currentUserId, () => {
      setRevisionOwner(owner => owner === currentUserId ? null : owner);
    });
  }, [currentUserId]);

  const dismissSemesterAnnouncement = useCallback(() => {
    if (!semesterAnnouncement) return;
    acknowledgeSemesterAnnouncement(semesterAnnouncement.userId);
    setSemesterAnnouncement(null);
  }, [semesterAnnouncement]);

  const contentSettings = useMemo(() => studySettingsForContent(settings, isAdmin), [settings, isAdmin]);
  const value = useMemo<StudyContextValue>(() => ({
    ariChoice,
    settings,
    contentSettings,
    isAdmin,
    hydrated,
    onboardingOpen,
    profileEditorOpen,
    semesterPromptOpen,
    suggestedSemester,
    authenticated,
    profile,
    saveStudyProfile,
    releaseUser,
    dismissReleaseNotice,
    firstYearRevisionUser,
    dismissFirstYearRevision,
    semesterAnnouncement,
    dismissSemesterAnnouncement,
    updateSettings,
    selectSemester,
    setProfileEditorOpen,
    dismissOnboarding,
    keepCurrentSemester
  }), [
    dismissSemesterAnnouncement,
    dismissOnboarding,
    authenticated,
    profile,
    saveStudyProfile,
    ariChoice,
    contentSettings,
    hydrated,
    isAdmin,
    keepCurrentSemester,
    onboardingOpen,
    profileEditorOpen,
    selectSemester,
    releaseUser,
    dismissReleaseNotice,
    firstYearRevisionUser,
    dismissFirstYearRevision,
    semesterAnnouncement,
    semesterPromptOpen,
    settings,
    suggestedSemester,
    updateSettings
  ]);

  return <UserStudyContext.Provider value={value}>{children}</UserStudyContext.Provider>;
}

export function useUserStudyContext(): StudyContextValue {
  const context = useContext(UserStudyContext);
  if (!context) throw new Error("useUserStudyContext muss innerhalb des UserStudyProvider verwendet werden.");
  return context;
}

function readLocalSettings(userId: string | null = null): UserStudySettings {
  if (typeof window === "undefined") return defaultStudySettings(false);
  try {
    return normalizeStudySettings(
      JSON.parse(window.localStorage.getItem(settingsKey(userId)) || "null"),
      false
    );
  } catch {
    return defaultStudySettings(false);
  }
}

function saveLocalSettings(settings: UserStudySettings, userId: string | null = null): void {
  try {
    window.localStorage.setItem(settingsKey(userId), JSON.stringify(settings));
  } catch {
    // Settings remain available in memory.
  }
}

function settingsKey(userId: string | null): string {
  return userId ? `${SETTINGS_KEY}:${userId}` : SETTINGS_KEY;
}

function localSettingsExist(userId: string): boolean {
  try {
    return window.localStorage.getItem(settingsKey(userId)) !== null;
  } catch {
    return false;
  }
}

function evaluateSemesterPrompt(
  settings: UserStudySettings,
  userId: string,
  setSuggested: (semester: StudySemester | null) => void,
  setOpen: (open: boolean) => void
): void {
  if (!settings.studyYear || !settings.semester) return;
  const period = semesterPeriod();
  if (!period || period.semester === settings.semester) return;
  const prompt = readSemesterPrompt(userId);
  if (prompt.lastSemesterPromptShown === period.id) return;
  setSuggested(period.semester);
  setOpen(true);
}

function readSemesterPrompt(userId: string): SemesterPromptState {
  try {
    return JSON.parse(window.localStorage.getItem(semesterPromptKey(userId)) || "{}") as SemesterPromptState;
  } catch {
    return {};
  }
}

function saveSemesterPrompt(userId: string, value: SemesterPromptState): void {
  safeSet(semesterPromptKey(userId), JSON.stringify(value));
}

function onboardingDismissedKey(userId: string): string {
  return `${ONBOARDING_DISMISSED_KEY}:${userId}`;
}

function semesterPromptKey(userId: string): string {
  return `${SEMESTER_PROMPT_KEY}:${userId}`;
}

function readBoolean(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Profile settings remain usable in memory when storage is unavailable.
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Profile settings remain usable in memory when storage is unavailable.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
