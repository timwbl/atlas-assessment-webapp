"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "./LearningLink";
import { useEffect, useId, useMemo, useState } from "react";
import { currentPlan } from "@/lib/plusClient";
import { studyActions } from "@/lib/learningActions";
import { practiceHref } from "@/lib/practicePool";
import { blockIcons } from "./blockIcons";
import { blockColor } from "@/lib/blockColors";
import { blockIdForContent, isAltfragenValue, isThreeDContent, legacySemesterId, matchesStudyProfile } from "@/lib/studyProgram";
import { loadStudyMenu } from "@/lib/assessmentClient";
import type { LectureIdentity } from "@/lib/studyMenu";
import type { ActiveQuizSession } from "@/lib/types";
import { formatBlockLabel } from "@/lib/blockLabels";
import { termQuery } from "@/lib/learningLocation";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { CloseRoundButton } from "./CloseRoundButton";
import { AtlasIcon } from "./AtlasIcon";
import type { MobileLearningData } from "./mobile/useMobileLearningData";
import styles from "./LearningActions.module.css";
import home from "./Dashboard.module.css";

export function useStudyActions(data: MobileLearningData) {
  const { settings } = useUserStudyContext();
  const plan = currentPlan();
  const { history, rounds, review } = useMemo(
    () => studyActions(data.assessments, data.progress),
    [data.assessments, data.progress],
  );
  const semester = legacySemesterId(settings.semester, settings.studyYear);
  const term = termQuery({ year: settings.studyYear, semester: semester || "" });
  const library = term.size ? "/assessments?" + term : "/assessments";
  const shorts = plan.mode === "free" ? plan.rounds.filter(r => r.kind === "short") : [];
  const allowance =
    plan.mode === "free"
      ? {
          practice: plan.rounds.some((r) => r.kind === "practice") ? 0 : 1,
          short: Math.max(0, 5 - shorts.length),
        }
      : null;
  const daily =
    plan.mode === "free"
      ? plan.rounds
          .filter((r) => !r.finished && !data.progress[r.id]?.activeSessionClearedAt)
          .reverse()
          .map((r) => {
            const saved = data.progress[r.id]?.activeSession;
            const item = data.allAssessments.find((a) => a.id === r.target);
            return {
              id: r.id,
              href: practiceHref(r.id),
              mode: "Training",
              name: r.kind === "short"
                ? "Kurzrunde " + (shorts.indexOf(r) + 1)
                : item ? item.lectureCode + " · " + item.title : "Tagesrunde",
              context: item ? formatBlockLabel(item.block) : "Heute",
              last: saved ? Date.parse(saved.lastOpenedAt) || 0 : 0,
              label: saved?.questionOrder.length
                ? "Frage " +
                  Math.min(saved.currentQuestionIndex + 1, saved.questionOrder.length) +
                  " von " +
                  saved.questionOrder.length
                : r.kind === "short"
                  ? "5 Fragen"
                  : "Fortsetzen",
            };
          })
          .sort((a, b) => b.last - a.last)
      : null;
  return {
    history,
    library,
    allowance,
    review: daily ? [] : review,
    rounds: daily || rounds,
    daily: !!daily,
    allSubmitted: plan.mode === "free" && plan.rounds.every(r => r.finished || data.progress[r.id]?.attempts.length),
    semester,
  };
}

type Props = { actions: ReturnType<typeof useStudyActions>; data: MobileLearningData; training?: boolean };

export function NextRound({ data, actions, training = false }: Props) {
  const {contentSettings}=useUserStudyContext();
  const [expanded, setExpanded] = useState(false);
  const otherId = useId();
  const { rounds, library, daily, review, history, allowance } = actions;
  const exhausted = allowance && allowance.practice + allowance.short === 0 && !rounds.length;
  const allowanceText = allowance
    ? (allowance.practice ? "1 Übungsrunde" : "Übungsrunde genutzt") +
      " · " +
      allowance.short +
      " von 5 Kurzrunden übrig"
    : "";
  const primary = rounds[0],
    repeat = review[0];
  const finished = data.totalQuestions > 0 && data.seenCount >= data.totalQuestions;
  const first = !history.length;
  const lecture = primary && data.assessments.find((item) => item.id === primary.id);
  const active = primary && data.progress[primary.id]?.activeSession;
  const unavailable = !data.totalQuestions && !daily && !primary;
  const title = exhausted
    ? actions.allSubmitted ? "Alle Tagesrunden abgeschlossen" : "Alle Tagesrunden genutzt"
    : unavailable
      ? "Keine Übungen in diesem Semester"
      : primary?.name ||
        (daily
          ? "Tagesrunde wählen"
          : repeat?.title ||
            (finished
              ? "Alle Fragen bearbeitet"
              : first
                ? "Wähle deine erste Vorlesung"
                : "Nächste Vorlesung wählen"));
  const description = unavailable
    ? "Du kannst in den Übungen ein anderes Semester auswählen."
    : primary
      ? [primary.context, primary.mode, primary.label !== "Fortsetzen" && primary.label]
          .filter(Boolean)
          .join(" · ")
      : exhausted
        ? "Ab Mitternacht stehen dir wieder eine Übungsrunde und fünf Kurzrunden zur Verfügung."
        : daily
          ? allowanceText
          : repeat?.detail ||
            (finished
              ? "Wiederhole Fragen aus deinem Semester."
              : first
                ? "Im Training siehst du die Begründung nach jeder Frage."
                : (data.totalQuestions - data.seenCount).toLocaleString("de-CH") +
                  " ungesehene Fragen in deinen Übungen.");
  const href = exhausted
    ? "/downloads"
    : primary?.href || (daily ? "/train" : repeat?.href || (finished ? "/train" : library));
  const label = exhausted
    ? "Zu den Unterlagen"
    : unavailable
      ? "Semester wählen"
      : primary
        ? "Fortsetzen"
        : daily
          ? "Zum Training"
          : repeat?.label || (finished ? "Wiederholung wählen" : "Vorlesung wählen");
  if (data.loading) {
    const rounds = localLectures(data.progress);
    const saved = !daily && rounds.find(s=>matchesStudyProfile({
      id:s.assessmentId,block:s.blockId,lectureCode:s.lectureId || "",title:""
    },contentSettings));
    return (
      <section
        aria-busy="true"
        data-more={rounds.length > 1 || undefined}
        className={training ? styles.next : home.current}
      >
        {saved && !training ? <>
          <div className={home.context}>
            <span style={{color:blockColor(saved.blockId)}}><AtlasIcon name={blockIcons[blockIdForContent(saved.blockId) || ""] || "book"} size={21}/></span>
            {[formatBlockLabel(saved.blockId),saved.lectureId].filter(Boolean).join(" · ")}
          </div>
          <Pending shape="line" label="Vorlesung laden"/>
          <RoundPosition session={saved}/>
        </> : <Pending shape="list" layout="feature" label="Lernstand laden"/>}
      </section>
    );
  }
  if (data.error || data.ekpFailed)
    return (
      <section role="alert" className={styles.next}>
        <p>Der Lernstand konnte nicht geladen werden.</p>
        <button type="button" className="learn-link" onClick={data.retry}>
          Erneut versuchen
        </button>
      </section>
    );
  if (training && !primary) return null;
  const close = primary && <CloseRoundButton key={primary.id} id={primary.id} title={primary.name} session={active}/>;
  const moreRounds = rounds.slice(1).map(r => (
    <div className={styles.roundRow} key={r.id}>
      <Link href={r.href} prefetch={false}>
        {r.name}
        <span>{r.context} · {r.mode} · {r.label}</span>
      </Link>
      <CloseRoundButton id={r.id} title={r.name} session={data.progress[r.id]?.activeSession}/>
    </div>
  ));
  if (!training)
    return (
      <section className={home.current} aria-label={primary ? "Runde fortsetzen" : "Nächster Schritt"}>
        {primary && (
          <div className={home.context}>
            <span style={{ color: lecture ? blockColor(lecture.block) : "var(--atlas-active-text)" }}>
              <AtlasIcon
                name={lecture ? blockIcons[blockIdForContent(lecture) || ""] || "book" : "play"}
                size={21}
              />
            </span>
            {[primary.context, lecture?.lectureCode, primary.mode].filter(Boolean).join(" · ")}
            {close}
          </div>
        )}
        <h2>{lecture ? lecture.title : title}</h2>
        {active && primary && active.questionOrder.length ? (
          <RoundPosition session={active}/>
        ) : (
          (!primary || primary.label !== "Fortsetzen") && <p>{primary ? primary.label : description}</p>
        )}
        {data.stale && <p role="status">Gespeicherte Übersicht. Der Katalog ist möglicherweise veraltet.</p>}
        <Link data-next className="btn-primary" href={href} prefetch={false}>
          <AtlasIcon name={primary || repeat ? "play" : "book"} size={20} />
          {label}
        </Link>
        {rounds.length > 1 && (
          <>
            <button
              type="button"
              className={home.more}
              aria-expanded={expanded}
              aria-controls={otherId}
              onClick={() => setExpanded((value) => !value)}
            >
              {rounds.length - 1} weitere {rounds.length === 2 ? "Runde" : "Runden"}{" "}
              <AtlasIcon name="chevronDown" size={16} />
            </button>
            <div id={otherId} className={home.others} hidden={!expanded}>
              {moreRounds}
            </div>
          </>
        )}
      </section>
    );
  return (
    <section className={styles.next} aria-label={primary ? "Runde fortsetzen" : "Nächster Schritt"}>
      <div className={styles.roundHeading}>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {close}
      </div>
      {data.stale && <p role="status">Gespeicherte Übersicht. Der Katalog ist möglicherweise veraltet.</p>}
      <Link data-next className="btn-primary" href={href} prefetch={false}>
        <AtlasIcon name="play" size={20} />
        {label}
      </Link>
      {rounds.length > 1 && (
        <details>
          <summary>
            {rounds.length === 2 ? "Eine weitere offene Runde" : rounds.length - 1 + " weitere offene Runden"}
          </summary>
          {moreRounds}
        </details>
      )}
    </section>
  );
}

function RoundPosition({session}:{session:ActiveQuizSession}) {
  const total=session.questionOrder.length;
  const n=Math.max(1,Math.min(total,session.currentQuestionIndex+1));
  return <div className={home.position}>
    <span>Frage {n} von {total}</span>
    <span aria-hidden="true" className={home.track}><i style={{width:(100*n/total)+"%"}}/></span>
  </div>;
}

function localLectures(progress:MobileLearningData["progress"]) {
  return Object.values(progress).flatMap(row=>{
    const s=row.activeSession;
    return s?.questionOrder.length && s.assessmentId===row.assessmentId && s.assessmentId.startsWith("assessment_")
      && !!s.blockId && !isAltfragenValue(s.blockId) && !isThreeDContent(s.blockId) ? [s] : [];
  }).sort((a,b)=>Date.parse(b.lastOpenedAt)-Date.parse(a.lastOpenedAt));
}

// Preserve "Anderes Semester fortsetzen" without fetching all semesters.
// An archived lecture is skipped if the current menu is unavailable.
function useOtherRound(data:MobileLearningData, daily:boolean) {
  const [menu,setMenu]=useState<LectureIdentity>();
  const outside=useMemo(()=>{
    if (daily) return [];
    const visible=new Set(data.assessments.map(a=>a.id));
    return localLectures(data.progress).filter(s=>!visible.has(s.assessmentId));
  },[daily,data.assessments,data.progress]);
  const candidates=JSON.stringify(outside.map(s=>s.assessmentId));
  const known=data.otherResumeAssessment;
  useEffect(()=>{
    if (known || candidates==="[]") return;
    let live=true;
    async function read() {
      for (const id of JSON.parse(candidates) as string[]) {
        const source=await loadStudyMenu(id).catch(()=>null);
        if (!live) return;
        if (source && source.active!==false && !isAltfragenValue(source.block) && !isThreeDContent(source)) {
          setMenu({id,block:source.block,title:source.title,lectureCode:source.lectureCode});
          return;
        }
      }
    }
    void read();
    return ()=>{ live=false; };
  },[candidates,known]);
  const session=data.otherResume || outside.find(row=>row.assessmentId===menu?.id);
  return {session,more:known || (session && menu)};
}

export function StudyList({ data, actions }: Props) {
  const { review, history, daily, library } = actions;
  const recent = history.find((entry) => !entry.session)?.assessment;
  const count = Math.min(5, recent?.questionCount || 0);
  const {more,session} = useOtherRound(data,daily);
  return (
    <div className={styles.alternatives}>
      <h2>Gezielt üben</h2>
      <ul className={styles.list}>
        {review.map((row, index) => (
          <li
            key={row.href}
            id={review.findIndex((other) => other.kind === row.kind) === index ? row.kind : undefined}
          >
            <Link href={row.href} prefetch={false}>
              <AtlasIcon name={row.kind === "marked" ? "bookmark" : row.kind === "weak" ? "brain" : "target"} />
              <span>
                {row.title}
                <small>{row.detail}</small>
              </span>
              <strong>{row.label}</strong>
              <AtlasIcon name="chevronRight" />
            </Link>
          </li>
        ))}
        {recent && !daily && (
          <li>
            <Link prefetch={false} href={practiceHref(recent.id) + "?mode=training&quick=random&limit=" + count}>
              <AtlasIcon name="play" />
              <span>
                {count} zufällige {count === 1 ? "Frage" : "Fragen"}
                <small>
                  {formatBlockLabel(recent.block)} · {recent.lectureCode} · {recent.title}
                </small>
              </span>
              <AtlasIcon name="chevronRight" />
            </Link>
          </li>
        )}
        <li>
          <Link prefetch={false} href={library}>
            <AtlasIcon name="book" />
            <span>
              Vorlesung wählen<small>Training oder Prüfung</small>
            </span>
            <AtlasIcon name="chevronRight" />
          </Link>
        </li>
        {more && session && !daily && (
          <li className={styles.roundRow}>
            <Link href={practiceHref(more.id) + "?resume=1"} prefetch={false}>
              <AtlasIcon name="play" />
              <span>
                Anderes Semester fortsetzen
                <small>
                  {more.lectureCode} · {more.title} · Frage {session.currentQuestionIndex + 1} von{" "}
                  {session.questionOrder.length}
                </small>
              </span>
              <AtlasIcon name="chevronRight" />
            </Link>
            <CloseRoundButton key={more.id} id={more.id} title={more.lectureCode + " · " + more.title} session={session}/>
          </li>
        )}
      </ul>
      {!data.markedCount && <p>Mit dem Lesezeichen in der Frage merkst du sie dir für später.</p>}
    </div>
  );
}
