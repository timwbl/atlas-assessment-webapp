"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "./LearningLink";
import { useEffect, useState } from "react";
import { loadRoundSources, type RoundSource } from "@/lib/assessmentClient";
import { examPool, ROUND_SIZE } from "@/lib/altfragenCatalog";
import { estimatedMinutes } from "@/lib/practicePool";
import { roundCounts } from "@/lib/training";
import type { AssessmentProgress, ActiveQuizSession, QuizDefaults } from "@/lib/types";
import { CloseRoundButton } from "./CloseRoundButton";
import { AtlasIcon } from "./AtlasIcon";
import styles from "./TrainingChoices.module.css";

const kinds = [
  { key: "random", title: "Zufällig", icon: "target", hint: "Aus allen Fragen" },
  { key: "adaptive", title: "Adaptiv", icon: "brain", hint: "Mix nach Lernstand" },
  { key: "unseen", title: "Ungesehen", icon: "layers", hint: "Unbeantwortet" },
  { key: "weak", title: "Schwachstellen", icon: "sync", hint: "Falsch oder unsicher" },
] as const;

function sessionName(session: ActiveQuizSession) {
  return (
    kinds.find((k) => k.key === session.quickType)?.title ??
    (session.quickType === "marked"
      ? "Markiert"
      : session.quickType === "wrong"
        ? "Fehler"
        : session.mode === "exam"
          ? "Prüfung"
          : session.mode === "review"
            ? "Wiederholung"
            : "Training")
  );
}

type Props = {
  id: string;
  sources: RoundSource[];
  progress: Record<string, AssessmentProgress | null | undefined>;
  title?: string;
  altfragen?: boolean;
  catalogLabel?: string;
  reviewCount?: number;
  defaults?: QuizDefaults;
  depth?: number;
  minutesPerQuestion?: number;
  mode?: "training" | "exam";
};

export function TrainingChoices({
  id,
  sources,
  progress,
  title,
  altfragen,
  reviewCount,
  defaults,
  catalogLabel,
  depth,
  minutesPerQuestion,
  mode = "training",
}: Props) {
  const [pool, setPool] = useState<RoundSource[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const mixed = !!examPool(id);
  const saved = progress[id]?.activeSession;
  const session = saved?.questionOrder.length ? saved : null;
  const path = (id.startsWith("psy_") ? "/psychology" : "") + `/quiz/${encodeURIComponent(id)}?`;
  const origin = altfragen ? "&origin=altfragen" : "";
  const counts = roundCounts(mixed ? (pool ?? []) : sources, progress, depth || ROUND_SIZE);
  const loading = mixed && !pool;

  useEffect(() => {
    if (!mixed) return;
    const controller = new AbortController();
    setFailed(false);
    loadRoundSources(id, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setPool(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [mixed, id, retry]);

  const lecture = reviewCount !== undefined;
  const total = sources.reduce((n, source) => n + source.questionIds.length, 0);
  const size = Math.min(defaults?.limit || total, total);
  const prefix = size < total ? size + (size === 1 ? " Frage · " : " Fragen · ") : "";
  const feedback = defaults?.feedback === "Abgabe" ? "Feedback nach Abgabe" : "Feedback nach jeder Frage";
  const modes = defaults?.mode === "exam" ? ["exam", "training"] : ["training", "exam"];
  const defaultChoices = lecture && total > 0 && (
    <div className={styles.start}>
      {modes.map((choice, index) => (
        <Link
          key={choice}
          prefetch={false}
          className={index === 0 ? "btn-primary" : "btn-secondary"}
          href={path + "mode=" + choice + origin}
        >
          <AtlasIcon name={choice === "exam" ? "checklist" : "play"} size={20} />
          <span>
            {choice === "exam" ? "Prüfung" : "Training starten"}
            <small>
              {prefix}
              {choice === "exam" ? "Auswertung am Schluss" : feedback}
            </small>
          </span>
        </Link>
      ))}
    </div>
  );

  const options = (
    <div className={styles.choices} aria-busy={loading && !failed}>
      {loading && !failed && <Pending shape="list" label="Fragen zählen"/>}
      {failed && (
        <div role="alert">
          Fragenzahl nicht verfügbar.{" "}
          <button className="learn-link" type="button" onClick={() => setRetry((n) => n + 1)}>
            Erneut versuchen
          </button>
        </div>
      )}
      {!loading && !counts.random && <p>Hier sind noch keine Fragen verfügbar.</p>}
      {!!reviewCount && (
        <Link prefetch={false} href={path + "mode=review" + origin}>
          <span>
            <strong>Wiederholen</strong>
            <small>Fällig, unsicher oder markiert</small>
          </span>
          <span>
            {reviewCount} {reviewCount === 1 ? "Frage" : "Fragen"}
          </span>
          <AtlasIcon name="chevronRight" size={16} />
        </Link>
      )}
      {!loading &&
        (depth ? [kinds[1], kinds[0], ...kinds.slice(2)] : kinds).map((kind) => {
          const amount = counts[kind.key];
          if (!amount) return null;
          const href = path + "mode=" + mode + "&quick=" + kind.key + "&limit=" + (depth || amount) + origin;
          return (
            <Link key={kind.key} prefetch={false} href={href}>
              <span>
                <strong>
                  {kind.title}
                  {catalogLabel && <span className="sr-only"> · {title}</span>}
                </strong>
                <small>{kind.hint}</small>
              </span>
              <span>
                {amount} {amount === 1 ? "Frage" : "Fragen"}
                {depth && (!id.startsWith("psy_") || minutesPerQuestion) && (
                  <small>ca. {minutesPerQuestion ? amount * minutesPerQuestion : estimatedMinutes(depth, amount)} Min.</small>
                )}
              </span>
              <AtlasIcon name="chevronRight" size={16} />
            </Link>
          );
        })}
    </div>
  );

  return (
    <section className={styles.panel} aria-label={catalogLabel || title || "Runde wählen"}>
      {!lecture && !depth && (
        <strong>Kurztraining{(catalogLabel || title) && " · " + (catalogLabel || title)}</strong>
      )}
      {session && (
        <div className={styles.resumeRow}>
          <Link className={styles.resume} prefetch={false} href={path + "resume=1" + origin}>
            <AtlasIcon name="play" size={21} />
            <span>
              <strong>Runde fortsetzen</strong>
              <small>
                {sessionName(session)} · Frage {session.currentQuestionIndex + 1} von {session.questionOrder.length}
              </small>
            </span>
            <AtlasIcon name="arrowRight" size={18} />
          </Link>
          <CloseRoundButton id={id} title={title || catalogLabel || sessionName(session)} session={session}/>
        </div>
      )}
      {!session && defaultChoices}
      {lecture || session ? (
        <details>
          <summary className="atlas-disclosure-summary">
            Runde anpassen
            <AtlasIcon className="atlas-disclosure-chevron" name="chevronDown" size={16} />
          </summary>
          {session && defaultChoices}
          {!lecture && !depth && <p>Training mit {feedback}</p>}
          {options}
          {lecture && !reviewCount && !depth && <p>Für die Wiederholung kannst du Fragen mit dem Lesezeichen markieren.</p>}
        </details>
      ) : (
        options
      )}
    </section>
  );
}
