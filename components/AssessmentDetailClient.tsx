"use client";

import { courseLabel, psychologyLibraryLink } from "@/lib/psychologyCatalog";
import { currentQuestionStats } from "@/lib/currentQuestionStats";
import Link from "./LearningLink";
import { AtlasIcon } from "./AtlasIcon";
import { useVisibleSection } from "./useVisibleSection";
import { TrainingChoices } from "./TrainingChoices";
import { useEffect, useMemo, useState } from "react";
import { StudyAssessment } from "./StudyAssessment";
import { learningTag } from "@/lib/lectureSearch";
import { learningDescription, sourceDetails } from "@/lib/learningSources";
import styles from "./StudyDetail.module.css";
import { AssessmentPublicReviews } from "./AssessmentPublicReviews";
import { SummaryLinkPanel } from "./SummaryLinkPanel";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import { ASSESSMENT_ROUTE_CONTEXT_CHANGED_EVENT } from "@/lib/assessmentRouteContext";
import { toStudyMenu, type StudyMenu } from "@/lib/studyMenu";
import { EkpHistoryList } from "./EkpHistory";
import { EKP_CATALOG, ekpCatalog, isEkpSelfTest, isEkpPractice } from "@/lib/ekpAltfragen";
import { formatBlockLabel } from "@/lib/blockLabels";
import { altfragenCatalogBlocks, altfragenCatalogBlockLabel, altfragenCatalogExam, examSelection } from "@/lib/altfragenCatalog";
import { examLabel } from "@/lib/studyProgram";
import { cloudSyncAvailable, resetCloudProgress, syncAssessmentProgress } from "@/lib/cloudProgress";
import { returnToLibrary } from "@/lib/learningLocation";
import { exerciseLibraryHref } from "@/lib/librarySelection";
import { getProgress, PROGRESS_CHANGED_EVENT, resetProgress, countReviewQuestions } from "@/lib/progressStore";
import { getStoredSession } from "@/lib/supabaseClient";
import type { Assessment, AssessmentProgress } from "@/lib/types";

export function AssessmentDetailClient({ id }: { id: string }) {
  return <StudyAssessment id={id}>{(assessment) => <Detail key={id} assessment={assessment} />}</StudyAssessment>;
}

export function Detail({ assessment }: { assessment: Assessment | StudyMenu }) {
  const menu = useMemo(() => ("questions" in assessment ? toStudyMenu(assessment) : assessment), [assessment]);
  const id = assessment.id;
  const [reviewRef, showReviews] = useVisibleSection<HTMLDivElement>();
  const [progress, setProgress] = useState<AssessmentProgress>(() => getProgress(id));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const assessmentId = assessment.id;
    const updateProgress = () => setProgress(getProgress(assessmentId));
    updateProgress();
    window.addEventListener(PROGRESS_CHANGED_EVENT, updateProgress);
    return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, updateProgress);
  }, [assessment]);

  useEffect(() => {
    if (!assessment) return;
    window.dispatchEvent(
      new CustomEvent(ASSESSMENT_ROUTE_CONTEXT_CHANGED_EVENT, {
        detail: { area: isAltfragenBlock(assessment.block) ? "altfragen" : "assessments" },
      }),
    );
  }, [assessment]);

  const counts = useMemo(
    () => ({
      a: menu.typeA,
      kprim: menu.kprim,
      seen: currentQuestionStats(menu.questionIds, progress).filter((stat) => stat.seen > 0).length,
      review: countReviewQuestions(menu.questionIds, progress),
    }),
    [menu, progress],
  );
  const tags = menu.tags.filter(learningTag);
  const progressPercent = menu.questionIds.length ? Math.round((counts.seen / menu.questionIds.length) * 100) : 0;
  const psychology = id.startsWith("psy_");
  const description = psychology ? assessment.sourceSummary : learningDescription(assessment);
  const startsWithBasics = id.startsWith("assessment_j3_block") && menu.questionIds.length === 25 &&
    menu.questionIds.slice(0, 5).every((key, i) => key.endsWith("_g0" + (i + 1))) &&
    menu.quiz?.order !== "zufällig" && (!menu.quiz?.limit || menu.quiz.limit >= 25);
  const sources = sourceDetails(assessment);
  const lastScoreLabel = typeof progress?.lastScore === "number" ? `${progress.lastScore}%` : "-";
  const isAltfragen = isAltfragenBlock(assessment.block);
  const backHref = psychology ? psychologyLibraryLink(assessment.psychology) : isAltfragen
    ? examSelection(assessment)
    : returnToLibrary(getStoredSession()?.user.id || "", id, exerciseLibraryHref(assessment));
  const backLabel = isAltfragen ? "Zu den Altfragen" : "Zu den Übungen";
  const altfragenExam = isAltfragen ? altfragenCatalogExam(assessment) : null;
  const blocks = isAltfragen ? altfragenCatalogBlocks(assessment) : [];
  const blockLabel = psychology && assessment.psychology ? courseLabel(assessment.psychology) + " · " + assessment.psychology.areaTitle : blocks.length === 1 ? formatBlockLabel(blocks[0])
    : isAltfragen ? altfragenCatalogBlockLabel(assessment) : formatBlockLabel(assessment.block);

  return (
    <main id="top" className={"shell " + styles.page}>
      <header className={styles.intro}>
        <div className={styles.trail}>
          <Link href={backHref} aria-label={backLabel} className={styles.back}>
            <AtlasIcon name="chevronLeft" size={17} />
            {isAltfragen ? "Altfragen" : "Übungen"}
          </Link>
          <p className={styles.context}>
            {isEkpPractice(id)
              ? EKP_CATALOG.yearLabel + " · EKP"
              : ekpCatalog(id) ? EKP_CATALOG.yearLabel
              : [blockLabel, assessment.lectureCode, altfragenExam && examLabel(altfragenExam)]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </div>
        <h1 data-lecture>{assessment.title}</h1>
        <p className={styles.counts}>
          {!!counts.a && (
            <span>
              {counts.a} Typ-A-{counts.a === 1 ? "Frage" : "Fragen"}
            </span>
          )}
          {!!counts.kprim && (
            <span>
              {counts.kprim} K-prim-{counts.kprim === 1 ? "Frage" : "Fragen"}
            </span>
          )}
          {!!counts.review && <span>{counts.review} zur Wiederholung</span>}
        </p>
        {startsWithBasics && <p>Im Training startest du mit fünf Grundlagenfragen. Danach folgen 20 Fragen zur Vertiefung und Anwendung.</p>}
        {description && <p>{description}</p>}
        {psychology && <details>
          <summary className="learn-link">So zählt ATLAS im Training</summary>
          <p>Bei Typ A zählt die richtige Wahl einen Punkt. Bei K-prim zählen vier richtige Urteile einen Punkt, drei einen halben und weniger als drei null. Die offizielle Prüfungswertung kann abweichen.</p>
        </details>}
      </header>

      <div
        className={styles.body}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented || !(event.target instanceof Element)) return;
          if (event.target.closest("dialog, [role=dialog], [role=listbox]")) return;
          const group = event.target.closest<HTMLDetailsElement>("details[open]");
          if (!group || !event.currentTarget.contains(group)) return;
          event.preventDefault();
          group.open = false;
          group.querySelector("summary")?.focus();
        }}
      >
        <aside className={styles.launch} aria-label="Übung starten">
          <div>
            <TrainingChoices
              key={assessment.id}
              id={assessment.id}
              altfragen={isAltfragen}
              title={assessment.title}
              defaults={assessment.quiz}
              sources={[{ id: assessment.id, questionIds: menu.questionIds }]}
              progress={{ [assessment.id]: progress }}
              reviewCount={counts.review}
            />
          </div>
          {!psychology && <SummaryLinkPanel assessment={assessment} />}
        </aside>

        <section className={styles.score} aria-label="Dein Lernstand">
          <h2>Dein Lernstand</h2>
          <div className={styles.station}>
            <span>
              {counts.seen} von {menu.questionIds.length} Fragen gesehen
            </span>
            <progress aria-label="Anteil gesehener Fragen" value={progressPercent} max={100} />
          </div>
          {!progress.attempts.length ? (
            <p>Noch keine abgeschlossene Runde.</p>
          ) : (
            <dl>
              <div>
                <dt>Letzter Versuch</dt>
                <dd>{lastScoreLabel}</dd>
              </div>
              <div>
                <dt>Bestes Ergebnis</dt>
                <dd>{progress.bestScore}%</dd>
              </div>
              <div>
                <dt>Versuche</dt>
                <dd>{progress.attempts.length}</dd>
              </div>
            </dl>
          )}
          <details>
            <summary>
              Lernstand verwalten <AtlasIcon name="chevronDown" size={16} />
            </summary>
            {cloudSyncAvailable() && (
              <button
                type="button"
                disabled={busy}
                className="learn-link"
                onClick={async () => {
                  setBusy(true);
                  setMessage("Abgleich läuft");
                  try {
                    const ok = await syncAssessmentProgress(id);
                    setProgress(getProgress(id));
                    setMessage(ok ? "Lernstand abgeglichen." : "Abgleich ausstehend. Prüfe die Anmeldung.");
                  } catch {
                    setMessage("Der Abgleich ist fehlgeschlagen. Prüfe die Verbindung und versuche es erneut.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Jetzt synchronisieren
              </button>
            )}
            <button
              type="button"
              className="assessment-detail-reset-button"
              disabled={busy}
              onClick={async () => {
                if (
                  !confirm(
                    "Alle Versuche und die offene Runde für diese Übung auf diesem Gerät und im Konto löschen?",
                  )
                )
                  return;
                setBusy(true);
                try {
                  resetProgress(id);
                  setProgress(getProgress(id));
                  await resetCloudProgress(id);
                  setMessage("Fortschritt zurückgesetzt.");
                } catch {
                  setMessage(
                    "Der Fortschritt konnte nicht vollständig zurückgesetzt werden. Prüfe die Verbindung.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              Fortschritt zurücksetzen
            </button>
            {message && <p role="status">{message}</p>}
          </details>
        </section>

        <section className={styles.material}>
          {!!assessment.learningObjectives.length && (
            <details open={!isEkpPractice(id)}>
              <summary>
                Lernziele{isEkpPractice(id) ? " (" + assessment.learningObjectives.length + ")" : ""} <AtlasIcon name="chevronDown" size={17} />
              </summary>
              <ul>
                {assessment.learningObjectives.map((item) => (
                  <li key={item.id}>{item.text}</li>
                ))}
              </ul>
            </details>
          )}
          {!!sources.length && (
            <details>
              <summary>
                Quellen und Umfang <AtlasIcon name="chevronDown" size={17} />
              </summary>
              {sources.map((text) => (
                <p key={text}>
                  {text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
                    part.startsWith("https://") ? (
                      <a key={i} href={part} target="_blank" rel="noreferrer" className="underline">
                        {part.split("/")[2] || part}
                      </a>
                    ) : (
                      part
                    ),
                  )}
                </p>
              ))}
            </details>
          )}
          {!!tags.length && (
            <details>
              <summary>
                Themen <AtlasIcon name="chevronDown" size={17} />
              </summary>
              <p>{tags.join(" · ")}</p>
            </details>
          )}
        </section>
      </div>
      <div ref={reviewRef}>{!psychology && showReviews && <AssessmentPublicReviews assessmentId={id} />}</div>
      {"questions" in assessment && (isAltfragen || isEkpSelfTest(assessment.id)) && progress?.questionHistory && (
        <EkpHistoryList assessment={assessment} history={progress.questionHistory} />
      )}
    </main>
  );
}
