"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AUTH_SESSION_CHANGED_EVENT, ensureSession, getStoredSession } from "@/lib/supabaseClient";
import { PREVIEW_LIFETIME_MS, previewRemaining, type ProfilePreview } from "@/lib/profilePreview";
import { defaultStudySettings, semesterHeading } from "@/lib/studyProgram";
import { AtlasIcon } from "../AtlasIcon";
import { BrandContext } from "../BrandContext";
import { AtlasLogo } from "../ChristmasDecorations";
import { AtlasPlusMark } from "../AtlasPlusMark";
import { MembershipSign } from "../MembershipSign";
import { SupporterBadge } from "../SupporterBadge";
import { DashboardHeading } from "../DashboardHeader";
import { ExamScore, ReadinessBreakdown, ReadinessSources, readinessTitle } from "../ExamProgress";
import styles from "./ProfilePreview.module.css";

type Active = { snapshot: ProfilePreview; owner: string; start: number; deadline: number };
const time = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" });

export function useProfilePreview(personId: string) {
  const [view, setView] = useState<Active | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const end = useCallback((notice = "") => {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setView(null);
    setMessage(notice);
    requestAnimationFrame(() => trigger.current?.focus());
  }, []);

  useEffect(() => {
    const leave = () => end();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      pending.current?.abort();
    };
  }, [personId, end]);
  useEffect(() => {
    if (!view) return;
    const tick = () => {
      const ms = previewRemaining(view.deadline, Date.now(), performance.now() - view.start);
      const session = getStoredSession();
      if (!ms || view.snapshot.targetId !== personId || !session || session.user.id !== view.owner ||
          (session.expires_at && session.expires_at * 1000 <= Date.now())) {
        end("Die Vorschau ist beendet.");
      } else setRemaining(Math.ceil(ms / 1000));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    const expiry = window.setTimeout(tick, Math.max(0, view.deadline - Date.now()) + 1);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, tick);
    window.addEventListener("storage", tick);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(expiry);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, tick);
      window.removeEventListener("storage", tick);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [view, end, personId]);

  async function open() {
    if (pending.current || view) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const session = await ensureSession();
      if (controller.signal.aborted) return;
      if (!session) throw new Error();
      const start = performance.now(), requested = Date.now();
      const response = await fetch("/api/admin/profile-preview", {
        method: "POST", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ personId })
      });
      if (!response.ok) throw new Error();
      const snapshot: ProfilePreview = await response.json();
      const duration = snapshot.expiresAt - snapshot.openedAt;
      const current = getStoredSession();
      if (snapshot.targetId !== personId || !current || session.user.id !== current.user.id ||
          (current.expires_at && current.expires_at * 1000 <= Date.now()) ||
          !Number.isFinite(duration) || duration <= 0 || duration > PREVIEW_LIFETIME_MS) throw new Error();
      const deadline = requested + duration;
      const ms = previewRemaining(deadline, Date.now(), performance.now() - start);
      if (controller.signal.aborted || ms <= 0) return;
      setRemaining(Math.ceil(ms / 1000));
      setView({ owner: session.user.id, start, deadline, snapshot });
    } catch {
      if (!controller.signal.aborted) setMessage("Die Vorschau ist momentan nicht verfügbar. Bitte versuche es erneut.");
    } finally {
      if (pending.current === controller && !controller.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return { active: view?.snapshot, trigger, busy, message, open, end, remaining };
}

const tabs = ["Übersicht", "Lernstand", "Profil"] as const;

export function PreviewPanel({ snapshot: p, remaining, onEnd }: {
  snapshot: ProfilePreview; remaining: number; onEnd: () => void;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>("Übersicht");
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const panel = back.current?.closest(".atlas-dialog-panel");
    if (panel) panel.scrollTop = 0;
    back.current?.focus({ preventScroll: true });
  }, []);
  const { learning, settings, variant } = p;
  const label = settings ? semesterHeading(settings) : "Studienauswahl nicht verfügbar";
  const countdown = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
  return <section className={styles.preview} aria-label="Schreibgeschützte Vorschau">
    <div className={styles.bar}>
      <div><strong><AtlasIcon name="shield" size={17} /> Admin-Vorschau</strong>
        <small>Nur lesen · <span role="timer">{countdown}</span></small></div>
      <button ref={back} className="btn-secondary" onClick={() => onEnd()} type="button">Vorschau beenden</button>
    </div>
    <BrandContext.Provider value={{ variant, plan: { mode: "off" } }}>
      <div className={styles.screen} data-atlas-preview-accent={variant === "heart" ? "pink" : undefined}>
        <div className={styles.identity}>
          <span><AtlasLogo size={28} />{variant === "plus" ? <AtlasPlusMark /> : <>ATLAS<MembershipSign variant={variant} /></>}</span>
          <span>{p.supporter && <SupporterBadge compact />}{p.name || "Ohne Anzeigenamen"}</span>
        </div>
        <DashboardHeading mobile preview settings={settings ?? defaultStudySettings()} name={p.name.trim().split(/\s+/)[0]} />
        <div className={styles.tabs} role="group" aria-label="Ansicht wählen">
          {tabs.map(t => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
        </div>
        {tab === "Profil" ? <dl className={styles.facts}>
          <div><dt>Studium</dt><dd>{label}</dd></div>
          <div><dt>Prüfungen</dt><dd>{learning?.exams.map(e => e.name).join(", ") || "Keine Auswahl"}</dd></div>
          <div><dt>Zugang</dt><dd>{variant === "heart" || variant === "circle" ? "Close Circle" : p.access === "plus" ? "ATLAS+" : p.access === "free" ? "Gratiszugang" : "ATLAS"}</dd></div>
          <div><dt>Altfragen</dt><dd>{p.pastAccess ? "Freigeschaltet" : "Gesperrt"}</dd></div>
          <div><dt>Supporter*in</dt><dd>{p.supporter ? "Ja" : "Nein"}</dd></div>
          {settings && <div><dt>ARI</dt><dd>{settings.ariEnabled ? "Aktiv" : "Inaktiv"}</dd></div>}
        </dl> : !learning ? <p>Die synchronisierte Studienauswahl und der Lernstand sind nicht verfügbar.</p> : <>
          <h3>{label}</h3>
          {tab === "Übersicht" && <dl className={styles.stats}>
            <div><dt>Übungen</dt><dd>{learning.available}</dd></div>
            <div><dt>Fehler</dt><dd>{learning.wrong}</dd></div>
            <div><dt>Markiert</dt><dd>{learning.marked}</dd></div>
            <div><dt>Begonnen</dt><dd>{learning.active}</dd></div>
          </dl>}
          {learning.exams.map(({ name, data }) => <section className={styles.exam} key={name}>
            <div className={styles.score}>
              {!!data.totals.total && <ExamScore data={data} />}
              <div><strong>{name}</strong><p>{data.totals.total ? readinessTitle(data) : "Keine verfügbaren Fragen"}</p>
                {!!data.totals.total && <small>{data.totals.seen} von {data.totals.total} Fragen bearbeitet</small>}</div>
            </div>
            {tab === "Lernstand" && !!data.totals.total && <><ReadinessSources data={data} /><ReadinessBreakdown data={data} /></>}
          </section>)}
          {!learning.exams.length && tab === "Lernstand" && <p>Keine Prüfung für diese Auswahl.</p>}
          {tab === "Übersicht" && <>
            <h3>Letzte Aktivitäten</h3>
            {!learning.recent.length && <p>Noch keine Übungen in dieser Auswahl.</p>}
            <ul className={styles.recent}>{learning.recent.map((row, i) => <li key={i}>
              <span>{row.title}{row.open && <small> · Begonnen</small>}</span>
              <strong>{row.seen}/{row.total}</strong>
            </li>)}</ul>
          </>}
        </>}
        <footer>Letzte Synchronisierung · {p.lastSyncAt ? time.format(new Date(p.lastSyncAt)) : "Keine Lerndaten"}<br />
          Lokale Änderungen sind hier nicht sichtbar. Bei älteren Lerndaten kann die Readiness abweichen.</footer>
      </div>
    </BrandContext.Provider>
  </section>;
}
