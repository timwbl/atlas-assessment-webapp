"use client";

import Link from "next/link";
import { ProgressFocus } from "@/components/ExamProgress";
import { useEffect, useState } from "react";
import { AtlasIcon, type AtlasIconName } from "@/components/AtlasIcon";
import { ChristmasGarland } from "@/components/ChristmasDecorations";
import christmas from "@/components/ChristmasDecorations.module.css";
import { formatBlockLabel } from "@/lib/blockLabels";
import { isEkpSelfTest } from "@/lib/ekpAltfragen";
import { examForBlock } from "@/lib/studyProgram";
import { useMobileLearningData } from "./useMobileLearningData";

export function MobileHome() {
  const data = useMobileLearningData();
  const ekp = data.assessments.length===1 && isEkpSelfTest(data.assessments[0].id);
  const [name, setName] = useState("");

  useEffect(() => {
    function readName() {
      setName(window.localStorage.getItem("atlas-user-display-name")?.trim().split(/\s+/)[0] ?? "");
    }
    readName();
    window.addEventListener("atlas-profile-name-changed", readName);
    return () => window.removeEventListener("atlas-profile-name-changed", readName);
  }, []);

  const resumeAssessment = data.resume
    ? data.assessments.find(({ id }) => id === data.resume?.assessmentId)
    : null;
  const first = !resumeAssessment && !data.seenCount &&
    !data.assessments.some(a => data.progress[a.id]?.lastAttemptAt);
  const primary = first ? null : resumeAssessment ?? data.recentAssessment;
  const primaryUrl = primary
    ? `/quiz/${primary.id}?${resumeAssessment ? "resume=1" : "mode=training"}`
    : "/assessments";
  return (
    <main className="mobile-action-page mobile-only mobile-study-home" id="top">
      <header className="mobile-action-header">
        <div className={christmas.mobileGreeting}>
          <p className="eyebrow">{new Intl.DateTimeFormat("de-CH", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}</p>
          <ChristmasGarland />
        </div>
        <h1>{name ? `Hallo ${name}` : "Deine Lernübersicht"}</h1>
      </header>

      {data.loading ? <p role="status" className="mobile-exercise-count">Lernübersicht wird geladen …</p> : data.error ? (
        <p className="mobile-data-error" role="alert">{data.error}</p>
      ) : (
        <>
          <section className="dashboard-next-study">
            <p className="eyebrow">{first ? "Dein Einstieg" : resumeAssessment ? "Laufende Übung" : "Training"}</p>
            <h2>{primary?.title ?? "Wähle eine Übung"}</h2>
            {first && <p>{ekp ? "Starte mit den EKP-Selbsttestfragen. Im Training siehst du nach jeder Antwort die Erklärung."
              : "Wähle einen Block und eine Vorlesung. Im Training siehst du nach jeder Antwort die Erklärung."}</p>}
            {primary && (
              <p>
                {isEkpSelfTest(primary.id) ? "4. Studienjahr · EKP" : `${formatBlockLabel(primary.block)} · ${primary.lectureCode}`}
                {examForBlock(primary.block) ? ` · ${examForBlock(primary.block)}` : ""}
                {resumeAssessment && data.resume ? ` · Frage ${data.resume.currentQuestionIndex + 1}` : ` · ${primary.questionCount} Fragen`}
              </p>
            )}
            <Link className="btn-primary" href={primaryUrl}>
              <AtlasIcon name="play" />
              {first ? "Erste Übung wählen" : resumeAssessment ? "Fortsetzen" : primary ? "Training starten" : "Übungen öffnen"}
            </Link>
          </section>

          <section className="mobile-study-quick" aria-labelledby="mobile-quick-title">
            <h2 id="mobile-quick-title">{first ? "Weitere Möglichkeiten" : "Kurz trainieren"}</h2>
            <ul className="dashboard-study-list">
              {first && <QuickLink href={ekp ? "/assessments?year=year4" : "/train"} icon="play" label="Kurz trainieren" detail={ekp ? "EKP" : "Fragen aus einem Block"} />}
              {first && <QuickLink href="/downloads" icon="book" label="Zusammenfassungen" />}
              {primary && (
                <QuickLink
                  href={`/quiz/${primary.id}?mode=training&quick=random&limit=5`}
                  icon="play"
                  label="5 zufällige Fragen"
                  detail={primary.lectureCode}
                />
              )}
              {data.wrongTarget && (
                <QuickLink
                  href={`/quiz/${data.wrongTarget.id}?mode=training&quick=wrong&limit=10`}
                  icon="target"
                  label="Offene Fehler wiederholen"
                  detail={data.wrongTarget.lectureCode}
                />
              )}
              {data.markedTarget && (
                <QuickLink
                  href={`/quiz/${data.markedTarget.id}?mode=training&quick=marked&limit=10`}
                  icon="bookmark"
                  label="Markierte Fragen üben"
                  detail={data.markedTarget.lectureCode}
                />
              )}
              {data.otherResume && data.otherResumeAssessment && (
                <QuickLink
                  href={`/quiz/${data.otherResume.assessmentId}?resume=1`}
                  icon="book"
                  label="Übung aus anderem Semester fortsetzen"
                  detail={`${data.otherResumeAssessment.lectureCode} · Frage ${data.otherResume.currentQuestionIndex + 1}`}
                />
              )}
              {!first && <QuickLink href="/train" icon="checklist" label="Alle Trainingsmöglichkeiten" />}
            </ul>
          </section>

        </>
      )}
      {(!data.loading || data.allAssessments.length > 0) && !data.error &&
        <ProgressFocus learning={data} home wrongCount={data.wrongCount} markedCount={data.markedCount}
          active={data.assessments.filter(a=>data.progress[a.id]?.activeSession).length} />}
    </main>
  );
}

function QuickLink({ href, icon, label, detail }: { href: string; icon: AtlasIconName; label: string; detail?: string }) {
  return (
    <li>
      <Link className="dashboard-study-row" href={href}>
        <AtlasIcon name={icon} />
        <span className="dashboard-study-label"><strong>{label}</strong></span>
        {detail ? <small className="dashboard-study-count">{detail}</small> : <span />}
        <AtlasIcon name="chevronRight" />
      </Link>
    </li>
  );
}
