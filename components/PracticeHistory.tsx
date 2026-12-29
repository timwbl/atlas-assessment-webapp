"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "./LearningLink";
import { CloseRoundButton } from "./CloseRoundButton";
import { useMemo, useState } from "react";
import { Bookmark, ChevronRight, ArrowUpRight } from "lucide-react";
import { practiceHistory, practiceView, views, type PracticeView } from "@/lib/practiceHistory";
import type { MobileLearningData } from "./mobile/useMobileLearningData";
import styles from "./PracticeHistory.module.css";

const empty = {
  recent: "Nach deiner ersten Übung siehst du hier, was du schon bearbeitet hast.",
  running: "Du hast keine angefangenen Übungen.",
  wrong: "Aktuell sind keine Fehler offen.",
  marked: "Markiere Fragen beim Üben, um sie hier wiederzufinden."
};
const pageSize = 5;

export function PracticeHistory({ data }: { data: MobileLearningData }) {
  const [view, setView] = useState<PracticeView>("recent");
  const [limit, setLimit] = useState(pageSize);
  const rows = useMemo(() => practiceHistory(data.assessments, data.progress), [data.assessments, data.progress]);
  const visible = useMemo(() => practiceView(rows, view), [rows, view]);
  // The parent already offers one retry for both the history and the score.
  if (!rows.length && (data.error || data.ekpFailed)) return null;
  return <section className={styles.panel} aria-labelledby="history-title">
    <header className={styles.head}>
      <h2 id="history-title">Übungsverlauf</h2>
      <Link href="/assessments">Alle Übungen <ArrowUpRight size={16} aria-hidden/></Link>
    </header>
    {rows.length > 0 && <div role="group" aria-label="Übungen filtern" className={styles.views}>
      {(Object.keys(views) as PracticeView[]).map(tab =>
        <button type="button" key={tab} aria-pressed={tab === view}
          onClick={() => { setView(tab); setLimit(pageSize); }}>{views[tab]}</button>)}
    </div>}
    <div aria-live="polite" className={styles.sr}>
      {!data.loading && !data.error && !data.ekpFailed && `${visible.length} Übungen · ${views[view]}`}
    </div>
    {visible.length ? <>
      <div className={styles.columns} aria-hidden>
        <span>Übung</span><span>Bearbeitet</span><span>Offene Fehler</span><span>Letzte Runde</span>
      </div>
      <ul className={styles.list}>
        {visible.slice(0, limit).map(({ assessment, meta, seen, wrong, marked, score, session }) => {
          const id = encodeURIComponent(assessment.id);
          const resume = view === "running" && session;
          return <li key={assessment.id} className={session ? styles.running : undefined}>
            <Link className={styles.row} href={resume ? `/quiz/${id}?resume=1` : `/assessment/${id}`}>
              <div className={styles.title}>
                <strong>{assessment.title}</strong>
                <div>{meta}
                  {!!marked && <span className={styles.mark}><Bookmark size={13} fill="currentColor" aria-hidden/>
                    {marked}<span className={styles.sr}> markiert</span></span>}
                </div>
              </div>
              <div className={styles.count}>
                <span>{seen} / {assessment.questionCount}<span className={styles.sr}> bearbeitet</span></span>
                <span className={styles.bar} aria-hidden><span style={{width: `${100 * seen / Math.max(1, assessment.questionCount)}%`}}/></span>
              </div>
              <span className={wrong ? styles.wrong : styles.done}>{wrong ? `${wrong} Fehler` : seen ? "Fehlerfrei" : ""}</span>
              <span className={styles.score}>{session ? <span className={styles.active}>{resume ? "Fortsetzen" : "Läuft"}</span>
                : score !== null ? <><span className={styles.sr}>Zuletzt </span>{score} %</> : null}</span>
              {!session && <ChevronRight size={16} className={styles.arrow} aria-hidden/>}
            </Link>
            {session && <CloseRoundButton id={assessment.id} title={assessment.lectureCode + " · " + assessment.title} session={session}/>}
          </li>;
        })}
      </ul>
      {(visible.length > pageSize) && <button type="button" className={styles.more}
        onClick={() => setLimit(limit < visible.length ? limit + pageSize : pageSize)}>
        {limit < visible.length ? `Weitere anzeigen · ${visible.length - limit}` : "Weniger anzeigen"}
      </button>}
    </> : data.loading ? <Pending shape="list" layout="table" label="Fortschritt laden"/> :
      <div className={styles.empty} role="status">{empty[view]}</div>}
  </section>;
}
