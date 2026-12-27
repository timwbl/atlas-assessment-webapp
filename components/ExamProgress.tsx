"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "./LearningLink";
import { useEffect, useMemo, useState } from "react";
import { examFocus, type ExamFocus } from "@/lib/examFocus";
import {
  examInsights,
  READINESS_POINTS,
  READINESS_SAMPLE,
  READINESS_WEIGHTS,
  type ReadinessComponent,
} from "@/lib/examInsights";
import { learningPhase, profileExams, profileTerm, type ExamTerm } from "@/lib/examSemester";
import { registeredBlock } from "@/lib/blockRegistry";
import { examLabel } from "@/lib/studyProgram";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { useExamSupplement } from "./useExamSupplement";
import type { ReadinessOverview } from "@/lib/readinessPreview";
import { useVisibleSection } from "./useVisibleSection";
import { ReadinessRing } from "./ReadinessRing";
import { useReadinessPreview } from "./useReadinessPreview";
import type { MobileLearningData } from "./mobile/useMobileLearningData";
import { AtlasIcon } from "./AtlasIcon";
import styles from "./ExamProgress.module.css";

type Insights = ReturnType<typeof examInsights>;

export function useExamClock() {
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setTime(Date.now());
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return time;
}

export function sourceLabels(data: ReadinessOverview) {
  return {
    past: data.self.total ? "Altprüfungsfragen" : "Altfragen",
    practice: data.self.total ? data.sources.practice.total > data.self.total ? "Übungen und Selbsttest" : "Selbsttestfragen" : "Übungsfragen",
  };
}

export function readinessTitle(data: ReadinessOverview) {
  return data.split
    ? "Gesamt-Readiness"
    : data.sources.past.total
      ? "Altfragen-Readiness"
      : data.self.total && data.sources.practice.total === data.self.total
        ? "Selbsttest-Readiness"
        : "Übungs-Readiness";
}

export function readinessStatus(data: Insights) {
  if (!data.totals.seen) return "Startwert · Noch keine Antworten";
  if (data.split && !data.past.seen) return `0 von ${data.past.total.toLocaleString("de-CH")} ${sourceLabels(data).past}`;
  if (data.split && !data.sources.practice.seen) return `0 von ${data.sources.practice.total.toLocaleString("de-CH")} ${sourceLabels(data).practice}`;
  return data.early ? "Erste Einschätzung" : "Aktueller Lernstand";
}

export function ExamScore({
  data,
  entryKey,
  detail = false,
}: {
  data: ReadinessOverview;
  entryKey?: string;
  detail?: boolean;
}) {
  return (
    <ReadinessRing
      score={data.index}
      entryKey={entryKey}
      size={detail ? "detail" : "small"}
      label={`${readinessTitle(data)} ${data.index} von 100${data.totals.seen ? "" : " · Startwert"}`}
    />
  );
}

export function ReadinessSources({ data }: { data: ReadinessOverview }) {
  if (!data.split) return null;
  const labels = sourceLabels(data);
  return (
    <dl className={styles.sources} aria-label="Readiness nach Fragenart">
      {(["past", "practice"] as const).map((key) => {
        const source = data.sources[key];
        return (
          <div key={key}>
            <dt>
              {labels[key]} <span>{READINESS_WEIGHTS[key]} % Gewicht</span>
            </dt>
            <dd>
              <span className={styles.track} aria-hidden="true">
                <i style={{ width: source.index + "%" }} />
              </span>
              <b>
                {!source.seen && <small>Startwert </small>}
                {source.index}
                <small>/100</small>
              </b>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

const formatPoints = new Intl.NumberFormat("de-CH", { maximumFractionDigits: 1 });
const pointLabels: Record<ReadinessComponent, string> = {
  coverage: "Abdeckung",
  latest: "Letzte Versuche",
  first: "Erstversuche",
};
const pointTypes = Object.keys(pointLabels) as ReadinessComponent[];

export function ReadinessBreakdown({ data }: { data: Pick<ReadinessOverview, "points"> }) {
  return (
    <dl className={styles.breakdown} aria-label="Beiträge zum Readiness-Score in Punkten">
      {pointTypes.map((key) => {
        const value = data.points[key];
        const maximum = READINESS_POINTS[key];
        return (
          <div key={key} data-part={key}>
            <dt>{pointLabels[key]}</dt>
            <dd>
              <span>
                <b>{formatPoints.format(value)}</b>
                <small> / {maximum} Pkt.</small>
              </span>
              <span className={styles.pointTrack} aria-hidden="true">
                <i style={{ width: `${(value / maximum) * 100}%` }} />
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function ReadinessGuide({
  data,
  split = data?.split,
  children,
}: {
  data?: ReadinessOverview;
  split?: boolean;
  children?: React.ReactNode;
}) {
  const labels = data ? sourceLabels(data) : { past: "Altfragen", practice: "Übungsfragen" };
  return (
    <details className={styles.guide}>
      <summary>Wie entsteht die Readiness?</summary>
      {children}
      {split && (
        <p>
          {labels.past} zählen {READINESS_WEIGHTS.past} %, {labels.practice} {READINESS_WEIGHTS.practice} %. Ist
          nur eine Fragenart verfügbar, zählt sie zu 100 %.
        </p>
      )}
      <dl>
        <div>
          <dt>
            <b>{READINESS_POINTS.coverage} Pkt.</b>Abdeckung
          </dt>
          <dd>Anteil bearbeiteter Fragen</dd>
        </div>
        <div>
          <dt>
            <b>{READINESS_POINTS.latest} Pkt.</b>Letzte Versuche
          </dt>
          <dd>Trefferquote der letzten Antwort je Frage</dd>
        </div>
        <div>
          <dt>
            <b>{READINESS_POINTS.first} Pkt.</b>Erstversuche
          </dt>
          <dd>Trefferquote der ersten Antwort je Frage</dd>
        </div>
      </dl>
      <p>
        Die Trefferquoten erhalten ihr volles Gewicht ab {READINESS_SAMPLE} verschiedenen beantworteten Fragen je
        Fragenart. Enthält eine Fragenart weniger Fragen, reichen alle verfügbaren Fragen.
      </p>
      <p>
        ATLAS zählt vollständige Antworten aus abgeschlossenen Runden. Für die Trefferquoten zählt eine Frage als
        richtig, wenn du die volle Punktzahl erzielt hast.
      </p>
      <p>ATLAS rundet den Gesamtwert nach dem Addieren. Der Startwert ist 1.</p>
    </details>
  );
}

function BlockHint({ focus, exam }: { focus: ExamFocus; exam: string }) {
  return (
    <Link prefetch={false} href={focus.href} className={styles.blockHint}>
      <div>
        <strong>
          {exam} · Block {registeredBlock(focus.block)?.number} wiederholen
        </strong>
        <span>
          Bei {focus.missed} von {focus.total} Fragen war deine letzte Antwort falsch. Gezählt werden die letzten
          30 Tage.
        </span>
      </div>
      <b>
        {focus.practice ? "Block trainieren" : "Altfragen üben"} <AtlasIcon name="arrowRight" size={15} />
      </b>
    </Link>
  );
}

function ExamCards({
  term,
  now,
  learning,
  home = false,
  hintsOnly = false,
}: {
  home?: boolean;
  hintsOnly?: boolean;
  term: ExamTerm;
  now: number;
  learning: MobileLearningData;
}) {
  const { settings } = useUserStudyContext();
  const { progress, owner } = learning;
  const { catalogs, pending, access, failure, retry } = useExamSupplement(term, learning);
  const rows = useMemo(
    () =>
      profileExams(term, settings).map((exam) => ({
        exam,
        data: pending || hintsOnly ? null : examInsights(catalogs, progress, term.year, exam),
        focus: !pending ? examFocus(catalogs, progress, term.year, exam, now) : null,
      })),
    [term, settings, catalogs, progress, now, pending, hintsOnly],
  );

  if (hintsOnly)
    return (
      <>{rows.map(({ exam, focus }) => focus && <BlockHint key={exam} exam={examLabel(exam)} focus={focus} />)}</>
    );
  return (
    <>
      {failure && !(home && (learning.error || learning.ekpFailed)) && <ScoreFailure message={failure} retry={retry}/>}
      <div className={styles.comparison}>
        {rows.map(({ exam, data, focus }) => (
          <div key={exam}>
            <ExamRow {...{ owner, term, exam, data, pending, access, home }} failed={!!failure} />
            {focus && <BlockHint exam={examLabel(exam)} focus={focus} />}
          </div>
        ))}
      </div>
      {((pending && !failure) || rows.some(row => row.data?.totals.total)) && (
        <ReadinessGuide
          split={rows.some((row) => row.data?.split)}
          data={rows.length === 1 ? rows[0].data ?? undefined : undefined}
        >
          {rows.map(
            ({ exam, data }) =>
              data && data.totals.total > 0 && (
                <section key={exam} className={styles.points}>
                  {rows.length > 1 && <h3>{examLabel(exam)}</h3>}
                  <ReadinessSources data={data} />
                  <ReadinessBreakdown data={data} />
                </section>
              ),
          )}
        </ReadinessGuide>
      )}
    </>
  );
}

export function ScoreFailure({message,retry}:{message:string;retry:()=>void}) {
  return <div className={styles.failure} role="alert">
    <span>{message}</span>
    <button type="button" className="learn-link" onClick={retry}>Erneut versuchen</button>
  </div>;
}

function AnswerSummary({ data }: { data?: ReadinessOverview | null }) {
  const { totals, first, last } = data || {};
  const entries = [
    { name: "Fragen bearbeitet", count: totals?.seen, total: totals?.total },
    { name: "Zuletzt richtig", count: last?.correct, total: last?.known },
    { name: "Im Erstversuch richtig", count: first?.correct, total: first?.known },
  ];
  return (
    <dl className={styles.answers}>
      {entries.map(({ name, count, total }) => (
        <div key={name} aria-hidden={total===undefined || undefined}>
          <dt>{name}</dt>
          <dd>
            {total===undefined || count===undefined ? <Pending shape="line" label=""/> : total ? (
              <>
                {count.toLocaleString("de-CH")} <span>von {total.toLocaleString("de-CH")}</span>
              </>
            ) : (
              <span>Noch offen</span>
            )}
            <span aria-hidden className={styles.track}>
              <i style={{ width: (total && count ? (100 * count) / total : 0) + "%" }} />
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ExamRow({
  owner,
  term,
  exam,
  data,
  pending,
  access,
  home,
  failed,
}: {
  home: boolean;
  owner: string;
  term: ExamTerm;
  exam: ExamTerm["exams"][number];
  data: Insights | null;
  pending: boolean;
  access?: boolean;
  failed: boolean;
}) {
  const scope = term.id + ":" + exam;
  const cached = useReadinessPreview(owner, scope, data, pending, access);
  const visible = pending ? cached : data;
  return (
    <Link prefetch={false} className={styles.examRow} href={`/progress/exams?term=${term.id}&exam=${exam}`}
      data-score-state={cached ? "saved" : pending ? "pending" : "current"}>
      {visible?.totals.total ? (
        <ExamScore entryKey={scope} data={visible} />
      ) : (
        pending && !failed && <Pending shape="ring" label="Readiness berechnen"/>
      )}
      <div className={styles.rowCopy}>
        <strong>{examLabel(exam)}</strong>
        <span aria-hidden={!!visible?.totals.total || undefined}>
          {cached ? readinessTitle(cached) : failed ? "Readiness nicht verfügbar" : !data ? "Readiness" :
            data.totals.total ? readinessTitle(data) : "Noch keine verfügbaren Fragen"}
        </span>
        {cached && <span>Letzter Stand</span>}
        {data && data.totals.total > 0 && data.early && (
          <span>{!data.totals.seen ? <><span aria-hidden>Startwert · </span>Noch keine Antworten</> : readinessStatus(data)}</span>
        )}
      </div>
      {home && ((pending && !failed) || !!visible?.totals.total) && <AnswerSummary data={visible} />}
      <AtlasIcon name="chevronRight" size={18} />
    </Link>
  );
}

type Props = {
  learning: MobileLearningData;
  home?: boolean;
  wrongCount: number;
  markedCount: number;
  active: number;
};

export function ProgressFocus({ learning, home = false, wrongCount, markedCount, active }: Props) {
  const { settings, hydrated } = useUserStudyContext();
  const now = useExamClock();
  const term = profileTerm(settings);
  const inPhase = !!learningPhase(now);
  const [focusRef, visible] = useVisibleSection<HTMLElement>(!home);
  const showExams = inPhase && term && term.exams.length > 0;
  const unavailable = learning.error || learning.ekpFailed;
  const metric = (value:number) => learning.loading ? <Pending shape="line" label=""/> : unavailable ? "–" : value;
  const href = "/progress/exams";
  return (
    <section ref={focusRef} className={styles.focus} aria-label="Lernstand">
      <header>
        <div>
          {showExams && <small>{term.label}</small>}
          <h2>{showExams ? "Prüfungsfortschritt" : home ? "Lernfortschritt" : "Übungen"}</h2>
        </div>
        <Link prefetch={false} href={href} aria-label={showExams ? "Details zum Prüfungsfortschritt" : undefined}>
          {!term ? "Semester wählen" : showExams ? "Details" : "Prüfungsübersicht"}{" "}
          <AtlasIcon name="chevronRight" size={15} />
        </Link>
      </header>
      {hydrated && inPhase && !term && (
        <p className={styles.quiet}>Wähle dein Semester, um hier deinen Prüfungsfortschritt zu sehen.</p>
      )}
      {!showExams && !home && unavailable && <ScoreFailure
        message={learning.error || "Selbsttestfragen konnten nicht aktualisiert werden."} retry={learning.retry}/>}
      {showExams ? (
        <ExamCards key={term.id} learning={learning} term={term} now={now} home={home} />
      ) : (
        <dl className={styles.practice} aria-busy={learning.loading}>
          <div>
            <dt>Offene Fehler</dt>
            <dd>{metric(wrongCount)}</dd>
          </div>
          <div>
            <dt>Markiert</dt>
            <dd>{metric(markedCount)}</dd>
          </div>
          <div>
            <dt>Begonnen</dt>
            <dd>{metric(active)}</dd>
          </div>
        </dl>
      )}
      {!showExams && home && visible && hydrated && term && term.exams.length > 0 && (
        <ExamCards key={term.id} term={term} learning={learning} now={now} hintsOnly />
      )}
      <footer>
        <Link prefetch={false} href="/progress/journal">
          <AtlasIcon name="book" size={17} /> Fehlerjournal
        </Link>
        {home ? (
          <Link prefetch={false} href="/progress">
            Lernfortschritt <AtlasIcon name="arrowRight" size={16} />
          </Link>
        ) : (
          showExams && !learning.loading && !unavailable && (
            <span>
              {wrongCount} offene Fehler · {markedCount} markiert in Übungen
            </span>
          )
        )}
      </footer>
    </section>
  );
}
