"use client";

import Link from "next/link";
import { useEffect, useState, type MouseEvent } from "react";
import { loadRoundSources, type RoundSource } from "@/lib/assessmentClient";
import { examPool, ROUND_SIZE } from "@/lib/altfragenCatalog";
import { estimatedMinutes } from "@/lib/practicePool";
import { roundCounts } from "@/lib/training";
import type { AssessmentProgress, ActiveQuizSession } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDialog } from "./ui/AtlasDialog";
import styles from "./TrainingChoices.module.css";

const kinds = [
  {key:"random", title:"Zufällig", icon:"target", hint:"Aus allen Fragen"},
  {key:"adaptive", title:"Adaptiv", icon:"brain", hint:"Mix nach Lernstand"},
  {key:"unseen", title:"Ungesehen", icon:"layers", hint:"Unbeantwortet"},
  {key:"weak", title:"Schwachstellen", icon:"sync", hint:"Falsch oder unsicher"}
] as const;

function sessionName(session: ActiveQuizSession) {
  return kinds.find(k => k.key === session.quickType)?.title ??
    (session.quickType === "marked" ? "Markiert" : session.quickType === "wrong" ? "Fehler" :
     session.mode === "exam" ? "Prüfung" : session.mode === "review" ? "Wiederholung" : "Training");
}

type Props = {
  id: string;
  sources: RoundSource[];
  progress: Record<string, AssessmentProgress | null | undefined>;
  title?: string;
  altfragen?: boolean;
  catalogLabel?: string;
  reviewCount?: number;
  depth?: number; defaults?:{mode:string;feedback:string;limit:number};
};

export function TrainingChoices({id, sources, progress, title, altfragen, reviewCount, catalogLabel, depth,defaults}: Props) {
  const [pending, setPending] = useState<{href: string; label: string} | null>(null);
  const [pool, setPool] = useState<RoundSource[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const mixed = !!examPool(id);
  const saved = progress[id]?.activeSession;
  const session = saved?.questionOrder.length ? saved : null;
  const path = `/quiz/${encodeURIComponent(id)}?`;
  const origin = altfragen ? "&origin=altfragen" : "";
  const counts = roundCounts(mixed ? pool ?? [] : sources, progress, depth || ROUND_SIZE);
  const loading = mixed && !pool;

  useEffect(() => {
    if (!mixed) return;
    const controller = new AbortController();
    setFailed(false);
    loadRoundSources(id,controller.signal)
      .then(rows => { if (!controller.signal.aborted) setPool(rows); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  },[mixed,id,retry]);

  function start(event: MouseEvent<HTMLAnchorElement>, href: string, label: string) {
    if (!session) return;
    event.preventDefault();
    setPending({href,label});
  }
  const modes = [
    {key:"training", icon:"play", label:"Training", hint:defaults?.feedback==="Abgabe"?"Feedback nach Abgabe":"Direktes Feedback"},
    {key:"exam", icon:"checklist", label:"Prüfung", hint:"Auswertung am Schluss"},
    {key:"review", icon:"bookmark", label:"Wiederholen",
      hint: reviewCount ? `${reviewCount} fällig, unsicher oder markiert` : "Nichts zur Wiederholung"}
  ] as const;

  return <section className={styles.panel} aria-label={catalogLabel ? `Kurztraining · ${catalogLabel}` : title || "Fragerunden"}>
    {session && !catalogLabel &&
      <Link prefetch={false} className={styles.resume} href={`${path}resume=1${origin}`}>
        <AtlasIcon name="play" size={25} />
        <span><strong>Runde fortsetzen</strong>
          <small>{sessionName(session)} · Frage {session.currentQuestionIndex + 1} von {session.questionOrder.length}</small>
        </span>
        <AtlasIcon name="arrowRight" size={19} />
      </Link>}
    <div className={styles.group}>
      <header className={catalogLabel ? styles.compactHeader : undefined}>
        <strong>{session && !catalogLabel ? "Neue Runde" : "Kurztraining"}{" "}
          {catalogLabel && <span className={styles.catalogLabel}>{catalogLabel}</span>}
        </strong>
        {catalogLabel ? session && (
          <Link prefetch={false} className={styles.continueLink} href={`${path}resume=1${origin}`}
            aria-label={`${title}: ${sessionName(session)} fortsetzen, Frage ${session.currentQuestionIndex + 1} von ${session.questionOrder.length}`}
            title={`${sessionName(session)} · Frage ${session.currentQuestionIndex + 1} von ${session.questionOrder.length}`}>
            <AtlasIcon name="play" size={17} />
            Fortsetzen <span>{session.currentQuestionIndex + 1}/{session.questionOrder.length}</span>
          </Link>
        ) : title && <small>{title}</small>}
      </header>
      <div className={styles.grid} aria-busy={loading && !failed}>
        {(depth ? [kinds[1],kinds[0],...kinds.slice(2)] : kinds).map(kind => {
          const amount = counts[kind.key];
          const href = `${path}mode=${depth===35 ? "exam" : "training"}&quick=${kind.key}&limit=${depth || ROUND_SIZE}${origin}`;
          const hint = !loading && !amount ? (kind.key === "weak" ? "Keine vorhanden" :
            kind.key === "unseen" ? "Alle beantwortet" : "Keine Fragen") : kind.hint;
          const copy = <>
            <span className={styles.meta}>
              <AtlasIcon name={kind.icon} size={20} />
              <small>{loading ? "–" : `${amount} ${amount === 1 ? "Frage" : "Fragen"}`}</small>
            </span>
            <strong>{kind.title}{catalogLabel && <span className="sr-only"> · {title}</span>}</strong><small>{hint}{depth && amount ? ` · ca. ${estimatedMinutes(depth,amount)} Min.` : ""}</small>
          </>;
          return amount ? <Link key={kind.key} className={styles.kind} prefetch={false}
            href={href} onClick={event=>start(event,href,kind.title)}>{copy}</Link> :
            <div key={kind.key} className={styles.kind} role="link" aria-disabled="true">{copy}</div>;
        })}
      </div>
      {failed && <div role="alert" className={styles.error}>Fragen konnten nicht geladen werden.{" "}
        <button type="button" onClick={()=>setRetry(n=>n+1)}>Erneut versuchen</button></div>}
    </div>
    {reviewCount !== undefined && <div className={styles.modes}>
      {modes.slice().sort((a,b)=>Number(b.key===defaults?.mode)-Number(a.key===defaults?.mode)).map(mode=>{
        const href = `${path}mode=${mode.key}${origin}`;
        const copy = <><AtlasIcon name={mode.icon} size={20} /><span>
          <strong>{mode.label}</strong><small>{mode.key===defaults?.mode?"Standard · ":""}{mode.hint}{mode.key!=="review"&&defaults?.limit?" · "+defaults.limit+" Fragen":""}</small></span></>;
        return mode.key === "review" && !reviewCount
          ? <div key={mode.key} aria-disabled="true" role="link">{copy}</div>
          : <Link key={mode.key} href={href} prefetch={false} onClick={event=>start(event,href,mode.label)}>
            {copy}<AtlasIcon name="chevronRight" size={16}/></Link>;
      })}
    </div>}
    {pending && session && <AtlasDialog label="Laufende Runde ersetzen?" className="study-modal"
      onDismiss={()=>setPending(null)}>
      {dismiss=><div className={styles.confirm}>
        <h2>Laufende Runde ersetzen?</h2>
        <p>Du bist {catalogLabel && <>in «{title}» </>}bei Frage {session.currentQuestionIndex+1} von {session.questionOrder.length}.
          Wenn du «{pending.label}» startest, geht der Zwischenstand dieser Runde verloren.
          Abgeschlossene Versuche bleiben gespeichert.</p>
        <button className="btn-secondary" onClick={()=>dismiss()} type="button">Abbrechen</button>
        <Link prefetch={false} className="btn-primary" href={pending.href}>Neue Runde starten</Link>
      </div>}
    </AtlasDialog>}
  </section>;
}
