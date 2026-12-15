"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { semesterConfig } from "@/lib/studyProgram";
import { AtlasDialog } from "../ui/AtlasDialog";
import { ReleaseNotice } from "./ReleaseNotice";
import { SemesterAnnouncementDialog } from "./SemesterAnnouncementDialog";
import { StudyProfileSettings } from "./StudyProfileSettings";
import { useUserStudyContext } from "./UserStudyProvider";

export function StudyPrompts() {
  const {
    hydrated,
    onboardingOpen,
    profileEditorOpen,
    semesterPromptOpen,
    suggestedSemester,
    authenticated,
    releaseUser,
    dismissReleaseNotice,
    semesterAnnouncement,
    dismissSemesterAnnouncement,
    dismissOnboarding,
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

  return (
    <>
      {authenticated && releaseUser && !semesterAnnouncement && !onboardingOpen && !semesterPromptOpen && !profileEditorOpen &&
        ["/","/progress","/progress/journal","/progress/exams","/assessments","/altfragen","/train","/downloads"].includes(pathname) && (
        <ReleaseNotice key={releaseUser} onDismiss={dismissReleaseNotice} />
      )}
      {authenticated && semesterAnnouncement && !onboardingOpen && !semesterPromptOpen && !profileEditorOpen && (
        <SemesterAnnouncementDialog
          key={semesterAnnouncement.userId}
          closeCircle={semesterAnnouncement.closeCircle}
          onDismiss={dismissSemesterAnnouncement}
        />
      )}

      {authenticated && onboardingOpen && (
        <AtlasDialog className="study-modal" label="Lernprofil einrichten" onDismiss={dismissOnboarding}>
          {(dismiss) => (
            <>
              <StudyProfileSettings
                description="Wähle deine aktuelle Lernphase. Du kannst dies später jederzeit auf der Einstellungsseite ändern."
                onDone={dismissOnboarding}
                title="ATLAS einrichten"
              />
              <button className="auth-text-button" onClick={dismiss} type="button">
                Später einrichten · vorerst alle Inhalte anzeigen
              </button>
            </>
          )}
        </AtlasDialog>
      )}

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
                  const config = semesterConfig(semester);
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
