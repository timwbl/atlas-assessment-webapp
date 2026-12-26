"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import Link from "next/link";
import { useContext, useEffect, useId, useRef, useState } from "react";
import {
  PawPrint, Feather, Activity, Archive, CalendarDays, Check, ChevronRight, Circle, Cloud, CreditCard,
  GraduationCap, Heart, Pencil, RefreshCw, Target, X, type LucideIcon
} from "lucide-react";
import { ChristmasReceipt } from "./ChristmasReceipt";
import { SupporterThanks } from "./SupporterThanks";
import { SupporterBadge } from "./SupporterBadge";
import { BrandContext } from "./BrandContext";
import { useAriSettings } from "./companion/CompanionProvider";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { syncAllProgress, updateCurrentProfileName, type CloudProfile } from "@/lib/cloudProgress";
import { getStoredSession } from "@/lib/supabaseClient";
import { LOCAL_PROGRESS_SAVED_EVENT, PROGRESS_CONFIRMED_EVENT, pendingProgressIds } from "@/lib/progressStore";
import {
  ALTFRAGEN_ACCESS_CHANGED_EVENT, hasAltfragenPasswordAccess, loadOwnAltfragenRequest
} from "@/lib/altfragenAccess";
import {
  STUDY_YEARS, examLabel, examsForSemester, semesterConfig, semesterPeriod,
  semestersForStudyYear, settingsForSemester, type ExamId, type StudyYear, type UserStudySettings
} from "@/lib/studyProgram";
import styles from "./SettingsPageClient.module.css";

const nameKey = "atlas-user-display-name";

export function SettingsPageClient({ showSemesterAccess = false }: { showSemesterAccess?: boolean }) {
  const { hydrated, profile, authenticated } = useUserStudyContext();
  const { variant, plan, introActive } = useContext(BrandContext);
  const owner = getStoredSession()?.user;
  const unavailable = (!!owner || authenticated) && (!profile || owner?.id !== profile.id);
  return (
    <main id="top" className="shell settings-page-shell">
      <div className={styles.page} key={owner?.id || "guest"}>
        <h1>Mein Profil</h1>
        {!hydrated ? <div className={styles.identity}>
          <span className={styles.avatar} aria-hidden="true"/>
          <Pending shape="list" layout="compact" label="Profil laden"/>
        </div> :
          unavailable ? <div className={styles.offline} role="alert">
            <p>Dein Profil ist gerade nicht erreichbar. Prüfe deine Verbindung.</p>
            <button className={styles.action} onClick={() => window.location.reload()}>Erneut laden</button>
          </div> : <>
            <Identity profile={profile} email={owner?.email} />
            {profile && owner?.id === profile.id && !introActive && <SupporterThanks key={profile.id} account={profile.id} />}
            <StudySettings />
            <CompanionSettings />
            {(profile || showSemesterAccess) && <section aria-labelledby="account-heading">
              <h2 id="account-heading">Konto</h2>
              <div className={styles.panel}>
                {profile && <ChristmasReceipt key={profile.id} account={profile.id}/>}
                {profile && <SyncRow />}
                {profile && <AccessRow profile={profile} />}
                {showSemesterAccess && variant !== "admin" && variant !== "circle" && variant !== "heart" &&
                  <Link prefetch={false} className={styles.row} href="/abo">
                    <Label icon={CreditCard}>Semesterzugang</Label>
                    <span className={styles.trailing}>{plan.mode === "plus" || variant === "plus" ? "ATLAS+" : "Ansehen"}<ChevronRight /></span>
                  </Link>}
              </div>
            </section>}
          </>}
      </div>
    </main>
  );
}

export function CompanionSettings() {
  const controls = useAriSettings();
  if (!controls) return null;
  return <section className="companion-settings" aria-labelledby="ari-heading">
    <h2 id="ari-heading">Lernbegleiter</h2>
    <div className={styles.panel}>
      <button type="button" className={styles.row} role="switch" aria-checked={controls.enabled}
        onClick={() => controls.setEnabled(!controls.enabled)}>
        <Label icon={PawPrint}>ARI anzeigen</Label><span aria-hidden className={styles.toggle}/>
      </button>
      {controls.enabled && <button type="button" className={styles.row} role="switch" aria-checked={controls.reduced}
        onClick={() => controls.setReduced(!controls.reduced)}>
        <Label icon={Feather}>Bewegung reduzieren</Label><span aria-hidden className={styles.toggle}/>
      </button>}
      {controls.failed && <div role="status" className={styles.row}>
        <span>Nur lokal gespeichert. Abgleich ausstehend.</span>
        <button type="button" className={styles.action} onClick={() => controls.setEnabled(controls.enabled)}>Erneut versuchen</button>
      </div>}
    </div>
  </section>;
}

function Identity({ profile, email }: { profile: CloudProfile | null; email?: string }) {
  const { variant } = useContext(BrandContext);
  const [localName, setLocalName] = useState(() => {
    try { return profile ? "" : localStorage.getItem(nameKey) || ""; } catch { return ""; }
  });
  const name = localName || profile?.display_name?.trim() || "";
  const address = email || profile?.email;
  const domain = address?.lastIndexOf("@") ?? -1;
  const initials = name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  function close() {
    setDraft(null);
    setError(false);
    requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }));
  }

  async function save() {
    const next = draft?.trim();
    if (!next || next === name || busy) return;
    setBusy(true);
    setError(false);
    try {
      if (getStoredSession()?.user.id !== profile?.id) throw new Error();
      if (profile) await updateCurrentProfileName(next);
      try { localStorage.setItem(nameKey, next); } catch { if (!profile) throw new Error(); }
      setLocalName(next);
      window.dispatchEvent(new CustomEvent("atlas-profile-name-changed", { detail: next }));
      close();
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <section className={styles.identity} aria-label="Persönliche Angaben">
    <span className={styles.avatar} aria-hidden>{initials || "A"}</span>
    {editing ? <form className={styles.nameForm} onSubmit={event => { event.preventDefault(); void save(); }}
      onKeyDown={event => { if (event.key === "Escape" && !busy) close(); }}>
      <label htmlFor="profile-name">Anzeigename</label>
      <div>
        <input id="profile-name" ref={input} autoComplete="name" value={draft} disabled={busy}
          onChange={event => { setDraft(event.target.value); setError(false); }} placeholder="Vorname Nachname" />
        <button type="button" disabled={busy} aria-label="Abbrechen" title="Abbrechen" onClick={close}><X /></button>
        <button type="submit" disabled={busy || !draft.trim() || draft.trim() === name}
          aria-label="Name speichern" title="Name speichern"><Check /></button>
      </div>
      {error && <p role="alert">Name konnte nicht gespeichert werden. Bitte versuche es erneut.</p>}
    </form> : <>
      <div className={styles.person}>
        <div><strong>{name || (profile ? "ATLAS" : "Gastprofil")}</strong>
          {profile && variant !== "standard" && <span className={styles.role} data-role={variant}>
            {variant === "admin" && <><Activity />Admin</>}
            {variant === "plus" && "ATLAS+"}
            {variant === "circle" && <><Circle />Close-Circle</>}
            {variant === "heart" && <Heart aria-label="Herz" />}
          </span>}
          {profile?.atlas_supporter && <SupporterBadge />}
        </div>
        <span>{address && domain > 0
          ? <>{address.slice(0, domain + 1)}<wbr />{address.slice(domain + 1)}</>
          : address || "Lokal auf diesem Gerät"}</span>
      </div>
      <button ref={editButton} className={styles.edit} type="button" onClick={() => setDraft(name)}
        aria-label="Name ändern" title="Name ändern"><Pencil /><span>Name ändern</span></button>
    </>}
  </section>;
}

function Label({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <span className={styles.label}><Icon size={20} aria-hidden />{children}</span>;
}

type Choice<T extends string> = { id: T; label: string; description?: string; compact?: string };

function Picker<T extends string>({ title, icon, options, value, onSelect, disabled }: {
  title: string; icon: LucideIcon; options: Choice<T>[]; value: T | null;
  onSelect: (key: T) => void; disabled: boolean;
}) {
  const name = useId();
  return <div className={styles.setting} role="group" aria-label={title}>
    <Label icon={icon}>{title}</Label>
    <div className={styles.segment}>
      {options.map(({ id, label, description, compact }) => <label key={id}>
        <input type="radio" name={name} value={id} aria-label={description || label} checked={value === id}
          onChange={() => onSelect(id)} disabled={disabled} />
        <span>{compact ? <><span className={styles.long}>{label}</span><span className={styles.short}>{compact}</span></> : label}</span>
      </label>)}
    </div>
  </div>;
}

const years: Choice<StudyYear | "all">[] = [
  { id: "all", label: "Alle", description: "Alle Studienjahre" },
  ...STUDY_YEARS.map((year, i) => ({ id: year.id, label: (i + 1) + ". Jahr", compact: (i + 1) + ".", description: year.label }))
];

function StudySettings() {
  const { settings, saveStudyProfile, isAdmin, authenticated } = useUserStudyContext();
  const [draft, setDraft] = useState<UserStudySettings | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const value = draft ?? settings;
  const { studyYear, semester, examPreparation } = value;
  const terms = semestersForStudyYear(studyYear);
  const exams = examsForSemester(semester, studyYear);
  const exam = examPreparation.mode === "singleExam" ? examPreparation.selectedExams[0] : "all";
  const busy = state === "saving";
  const changed = draft !== null;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state !== "saved") return;
    const timer = window.setTimeout(() => setState("idle"), 3000);
    return () => window.clearTimeout(timer);
  }, [state]);

  function select(next: UserStudySettings) {
    setState("idle");
    setDraft(JSON.stringify(next) === JSON.stringify(settings) ? null : next);
  }

  function selectYear(id: StudyYear | "all") {
    const year = id === "all" ? null : id;
    if (year === settings.studyYear) { select(settings); return; }
    const suggested = semester || settings.semester || semesterPeriod()?.semester;
    if (year && suggested && semesterConfig(suggested, year)) {
      select(settingsForSemester(value, suggested, year));
    } else {
      select({ ...value, studyYear: year, semester: null, examPreparation: { mode: "semester", selectedExams: [] } });
    }
  }

  async function save() {
    if (!draft || busy) return;
    setState("saving");
    try {
      await saveStudyProfile(draft);
      setDraft(null);
      setState("saved");
      heading.current?.focus({ preventScroll: true });
    } catch { setState("error"); }
  }

  return <section aria-labelledby="study-heading">
    <header className={styles.heading}>
      <h2 id="study-heading" ref={heading} tabIndex={-1}>Studium</h2>
      <span role="status">{state === "saved" && <><Check size={16} />{authenticated ? "Gespeichert" : "Lokal gespeichert"}</>}</span>
    </header>
    <div className={styles.panel}>
      <Picker title="Studienjahr" icon={GraduationCap} options={years} value={studyYear || "all"}
        disabled={busy} onSelect={selectYear} />
      {studyYear && terms.length > 0 && <Picker title="Semester" icon={CalendarDays} value={semester} disabled={busy}
        options={terms.map(id => {
          const label = semesterConfig(id, studyYear)!.label.replace("Fachsemester", "Semester") + " (" + id.toUpperCase() + ")";
          return { id, label, compact: label.replace("Semester", "Sem.") };
        })} onSelect={term => select(settingsForSemester(value, term, studyYear))} />}
      {exams.length > 1 && <Picker<ExamId | "all"> title="Prüfungen" icon={Target} disabled={busy} value={exam}
        options={[{ id: "all", label: "Alle" }, ...exams.map(id => ({ id, label: examLabel(id) }))]}
        onSelect={id => select({ ...value, examPreparation: id === "all"
          ? { mode: "semester", selectedExams: exams } : { mode: "singleExam", selectedExams: [id] } })} />}
      {(exams.length === 1 || studyYear === "year4") &&
        <div className={styles.row}><Label icon={Target}>Prüfung</Label>
          <strong>{studyYear === "year4" ? "EKP" : examLabel(exams[0])}</strong>
        </div>}
      {changed && <div className={styles.save}>
        {state === "error" && <p role="alert">Speichern fehlgeschlagen. Deine Auswahl bleibt hier erhalten.</p>}
        <button type="button" disabled={busy} className={styles.action}
          onClick={() => { select(settings); heading.current?.focus({ preventScroll: true }); }}>Abbrechen</button>
        <button aria-busy={busy} type="button" disabled={busy} className={styles.primary}
          onClick={() => void save()}><ActionLabel busy={busy}>Auswahl speichern</ActionLabel></button>
      </div>}
    </div>
    <p className={styles.hint}>
      {studyYear === "year4" ? "EKP-Übungsfragen und den Selbsttest findest du unter «Übungen». Für Altprüfungsfragen brauchst du eine separate Freigabe." :
       studyYear === "year3" ? "Inhalte für das 3. Studienjahr folgen. Du kannst die Übungen anderer Studienjahre öffnen." :
       !studyYear ? "Wähle ein Studienjahr, um deine Prüfungsübersicht einzurichten." :
       !semester ? "Wähle dein Semester für die Prüfungsübersicht." :
       isAdmin ? "Die Auswahl gilt für deine Prüfungsübersicht. Als Admin siehst du weiterhin alle Studienjahre." :
       "Deine Auswahl bestimmt, welche Übungen und Prüfungen ATLAS dir zeigt."}
    </p>
  </section>;
}

function SyncRow() {
  const [sync, setSync] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [pending, setPending] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    function check() {
      setPending(pendingProgressIds().length > 0);
      setOnline(navigator.onLine);
    }
    check();
    const events = [LOCAL_PROGRESS_SAVED_EVENT, PROGRESS_CONFIRMED_EVENT, "storage", "online", "offline"];
    events.forEach(event => window.addEventListener(event, check));
    return () => events.forEach(event => window.removeEventListener(event, check));
  }, []);
  useEffect(() => {
    if (sync === "idle" || sync === "busy") return;
    const timer = window.setTimeout(() => setSync("idle"), 3200);
    return () => window.clearTimeout(timer);
  }, [sync]);
  async function run() {
    setSync("busy");
    try { await syncAllProgress(); setSync("done"); }
    catch { setSync("failed"); }
  }
  return <div className={styles.row}>
    <div className={styles.sync}>
      <Label icon={Cloud}>Lernfortschritt</Label>
      <span role="status">{!online ? (pending ? "Offline · Abgleich ausstehend" : "Offline") : sync === "busy" ? "Abgleich läuft"
        : sync === "failed" ? "Abgleich fehlgeschlagen" : pending ? "Abgleich ausstehend"
        : sync === "done" ? "Synchronisiert" : "Automatisch jede Minute"}</span>
    </div>
    <button className={styles.action} type="button" disabled={!online || sync === "busy"}
      aria-label="Jetzt synchronisieren" title="Jetzt synchronisieren" onClick={() => void run()}>
      <RefreshCw className={sync === "busy" ? styles.spin : undefined} size={17} /><span>Jetzt synchronisieren</span>
    </button>
  </div>;
}

function AccessRow({ profile }: { profile: CloudProfile }) {
  const { plan } = useContext(BrandContext);
  const [access, setAccess] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      if (plan.mode === "free") { setAccess("ATLAS+ erforderlich"); return; }
      if (plan.mode === "loading") { setAccess(""); return; }
      if (plan.mode === "error") { setAccess("Prüfung fehlgeschlagen"); return; }
      if (plan.mode === "plus" ? plan.approved : profile.role === "admin" || hasAltfragenPasswordAccess()) {
        setAccess("Freigeschaltet"); return;
      }
      try {
        const request = await loadOwnAltfragenRequest(profile);
        if (active) setAccess(request?.status === "pending" ? "Freigabe ausstehend" :
          request?.status === "denied" ? "Freigabe abgelehnt" :
          request?.status === "approved" ? (plan.mode === "plus" ? "Zugang prüfen" : "Freigeschaltet") : "Freigabe anfragen");
      } catch { if (active) setAccess("Prüfung fehlgeschlagen"); }
    }
    void load();
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, load);
    return () => { active = false; window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, load); };
  }, [profile, plan]);

  return <Link className={styles.row} href="/altfragen" prefetch={false}>
    <Label icon={Archive}>Altfragen</Label>
    <span className={styles.trailing}>{access || <Pending label="Freigabe prüfen"/>}<ChevronRight /></span>
  </Link>;
}
