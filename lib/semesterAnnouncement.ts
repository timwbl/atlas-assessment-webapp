"use client";

import { authRequest, ensureSession, type CloudUser } from "./supabaseClient";

const announcementKey = "atlas_semester_announcement_fs2027_seen";
const announcementStartsAt = Date.parse(process.env.NEXT_PUBLIC_ATLAS_SEMESTER_NOTICE_FROM || "");

export type SemesterAnnouncement = {
  userId: string;
  closeCircle: boolean;
  freePlus: boolean;
};

export function getSemesterAnnouncement(user: CloudUser, closeCircle: boolean, freePlus = false): SemesterAnnouncement | null {
  const signedInAt = Date.parse(user.last_sign_in_at || "");
  if (!(signedInAt >= announcementStartsAt) || user.user_metadata?.[announcementKey] === true) return null;

  if (wasAcknowledgedLocally(user.id)) {
    void saveAcknowledgement(user.id).catch(() => undefined);
    return null;
  }
  return { userId: user.id, closeCircle, freePlus };
}

export function acknowledgeSemesterAnnouncement(userId: string): void {
  try {
    window.localStorage.setItem(acknowledgementStorageKey(userId), "true");
  } catch {
    // The account acknowledgement also works when browser storage is unavailable.
  }
  void saveAcknowledgement(userId).catch(() => undefined);
}

async function saveAcknowledgement(userId: string): Promise<void> {
  const session = await ensureSession();
  if (session?.user.id !== userId) return;
  await authRequest<CloudUser>("user", {
    method: "PUT",
    body: JSON.stringify({ data: { [announcementKey]: true } })
  }, session.access_token);
}

function wasAcknowledgedLocally(userId: string): boolean {
  try {
    return window.localStorage.getItem(acknowledgementStorageKey(userId)) === "true";
  } catch {
    return false;
  }
}

function acknowledgementStorageKey(userId: string): string {
  return `${announcementKey}:${userId}`;
}
