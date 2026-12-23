"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { semesterConfig } from "@/lib/studyProgram";
import { AtlasDialog } from "../ui/AtlasDialog";
import { ChristmasGreeting } from "./ChristmasGreeting";
import { ReleaseNotice } from "./ReleaseNotice";
import { SemesterAnnouncementDialog } from "./SemesterAnnouncementDialog";
import { FirstStudySetup } from "./FirstStudySetup";
import { useUserStudyContext } from "./UserStudyProvider";

export function StudyPrompts() {
  const {
    hydrated,
    onboardingOpen,
    profileEditorOpen,
    semesterPromptOpen,
    suggestedSemester,
    authenticated,
    profile,
    releaseUser,
    dismissReleaseNotice,
    semesterAnnouncement,
    dismissSemesterAnnouncement,
    settings,
    keepCurrentSemester,
    selectSemester,
    setProfileEditorOpen
  } = useUserStudyContext();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!profileEditorOpen) return;
    setProfileEditorOpen(false);
    if (!pathname.startsWith("/settings")) router.push("/settings");
  }, [pathname, profileEditorOpen, router, setProfileEditorOpen]);

  if (!hydrated) return null;
  const readyForNotice = authenticated && !onboardingOpen && !semesterPromptOpen && !profileEditorOpen;

  return (
    <>
      {readyForNotice && profile && pathname === "/" && !releaseUser && !semesterAnnouncement && (
        <ChristmasGreeting key={profile.id} account={profile.id} />
      )}
      {readyForNotice && releaseUser && !semesterAnnouncement &&
        ["/","/progress","/progress/journal","/progress/exams","/assessments","/altfragen","/train","/downloads"].includes(pathname) && (
        <ReleaseNotice key={releaseUser} onDismiss={dismissReleaseNotice} />
      )}
      {readyForNotice && semesterAnnouncement && (
        <SemesterAnnouncementDialog
          key={semesterAnnouncement.userId}
          closeCircle={semesterAnnouncement.closeCircle}
          freePlus={semesterAnnouncement.freePlus}
          onDismiss={dismissSemesterAnnouncement}
        />
      )}

      {authenticated && onboardingOpen && <FirstStudySetup />}

      {authenticated && semesterPromptOpen && suggestedSemester && !onboardingOpen && !profileEditorOpen && (
        <AtlasDialog className="study-modal semester-change-modal" label="Semester wechseln" onDismiss={keepCurrentSemester}>
          {(dismiss) => (
            <>
              <p className="eyebrow">Lernphase</p>
              <h2>Neues Semester?</h2>
              <p>
                ATLAS hat erkannt, dass wahrscheinlich ein neues Semester begonnen hat. Welche Inhalte möchtest du aktuell lernen?
              </p>
              <div className="semester-change-options">
                {(["hs", "fs"] as const).map((semester) => {
                  const config = semesterConfig(semester, settings.studyYear);
                  return (
                    <button
                      className={suggestedSemester === semester ? "is-suggested" : ""}
                      key={semester}
                      onClick={() => selectSemester(semester)}
                      type="button"
                    >
                      <strong>{config?.label}</strong>
                      <span>{config?.shortLabel}</span>
                      {suggestedSemester === semester && <small>Wahrscheinlich aktuell</small>}
                    </button>
                  );
                })}
              </div>
              <button className="btn-secondary" onClick={dismiss} type="button">
                Aktuelle Auswahl behalten
              </button>
            </>
          )}
        </AtlasDialog>
      )}
    </>
  );
}
