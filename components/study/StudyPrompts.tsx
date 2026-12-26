"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { semesterConfig } from "@/lib/studyProgram";
import { AtlasDialog } from "../ui/AtlasDialog";
import { ChristmasGreeting, greetingVisit } from "./ChristmasGreeting";
import dynamic from "next/dynamic";
import { FirstStudySetup } from "./FirstStudySetup";
import { useUserStudyContext } from "./UserStudyProvider";

// Occasional notices do not have to block every exercise. The required
// semester setup stays in the initial bundle for a first visit.
const ReleaseNotice=dynamic(()=>import("./ReleaseNotice").then(module=>module.ReleaseNotice));
const SemesterAnnouncementDialog=dynamic(()=>import("./SemesterAnnouncementDialog").then(module=>module.SemesterAnnouncementDialog));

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
  const [postponed,setPostponed]=useState(false);
  const interrupted=onboardingOpen || semesterPromptOpen || !!semesterAnnouncement || !!releaseUser;
  useEffect(()=>{
    if (!interrupted) return;
    // Defer lower-priority announcements without recording them as acknowledged.
    if(profile?.id)greetingVisit.set(profile.id,Date.now());
    if(onboardingOpen || semesterPromptOpen || semesterAnnouncement)setPostponed(true);
  },[interrupted,profile?.id,onboardingOpen,semesterPromptOpen,semesterAnnouncement]);
  const studyRoute=["/","/progress","/progress/journal","/progress/exams","/assessments","/altfragen","/train","/downloads"].includes(pathname);

  useEffect(() => {
    if (!profileEditorOpen) return;
    setProfileEditorOpen(false);
    if (!pathname.startsWith("/settings")) router.push("/settings");
  }, [pathname, profileEditorOpen, router, setProfileEditorOpen]);

  if (!hydrated || pathname==="/downloads/anki") return null;
  const readyForNotice = studyRoute && authenticated && !onboardingOpen && !semesterPromptOpen && !profileEditorOpen;

  return (
    <>
      {readyForNotice && !postponed && profile && pathname === "/" && !releaseUser && !semesterAnnouncement && (
        <ChristmasGreeting key={profile.id} account={profile.id} />
      )}
      {readyForNotice && !postponed && releaseUser && !semesterAnnouncement && (
        <ReleaseNotice key={releaseUser} onDismiss={()=>{setPostponed(true);dismissReleaseNotice();}} />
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

      {studyRoute && authenticated && semesterPromptOpen && suggestedSemester && !onboardingOpen && !profileEditorOpen && (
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
