import type { BrandVariant } from "./brandAssets";
import type { ReadinessOverview } from "./readinessPreview";
import type { UserStudySettings } from "./studyProgram";

export const PREVIEW_LIFETIME_MS = 15 * 60 * 1000;

// Display-only snapshot. No session, question records, account metadata or write capability.
export type ProfilePreview = {
  targetId: string;
  openedAt: number;
  expiresAt: number;
  name: string;
  settings: UserStudySettings | null;
  variant: BrandVariant;
  access: "free" | "plus" | "included";
  supporter: boolean;
  pastAccess: boolean;
  lastSyncAt: string | null;
  learning: {
    exams: { name: string; data: ReadinessOverview }[];
    available: number;
    wrong: number;
    marked: number;
    active: number;
    recent: { title: string; seen: number; total: number; open: boolean }[];
  } | null;
};

export function previewRemaining(expiresAt: number, now: number, elapsed: number) {
  return Math.max(0, Math.min(expiresAt - now, PREVIEW_LIFETIME_MS - elapsed));
}
