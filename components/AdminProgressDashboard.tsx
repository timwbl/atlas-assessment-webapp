"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import { useCallback, useEffect, useState } from "react";
import { AdminDownloadHistory } from "./admin/AdminDownloadHistory";
import { PreviewPanel, useProfilePreview } from "./admin/ProfilePreview";
import { PersonalThanksEditor } from "./admin/PersonalThanksEditor";
import { SupporterBadge } from "./SupporterBadge";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDialog } from "./ui/AtlasDialog";
import {
  PEOPLE_PAGE_SIZE,
  readAdminPeople,
  setActivityTestAccount,
  readAdminPerson,
  type AdminPeopleFilters,
  type AdminPerson,
  type AdminPersonDetail
} from "@/lib/adminInsights";
import { loadAssessmentSummaries } from "@/lib/assessmentClient";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { setProfileAccess } from "@/lib/cloudProgress";
import styles from "./admin/AdminConsole.module.css";
import {memory,remember} from "./admin/editorial/client";
import { ActivityWorkspace } from "./admin/activity/ActivityWorkspace";
import { PersonActivity } from "./admin/activity/Profile";
import type { Filters, OpenPerson } from "@/lib/activity/reports";
import usage from "./admin/activity/Activity.module.css";

const defaultFilters: AdminPeopleFilters = {
  query: "", role: "all", year: "all", circle: "all", confirmation: "all", sort: "activity", page: 0
};

const date = new Intl.DateTimeFormat("de-CH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich"
});
const number = new Intl.NumberFormat("de-CH");
const years = [1, 2, 3, 4, 5, 6].map((year) => [String(year), `${year}. Studienjahr`] as const);
const accessLabels = { pending: "Offen", approved: "Freigegeben", denied: "Abgelehnt" };
const orderLabels = { pending: "Zahlung offen", paid: "Bezahlt", refunded: "Erstattet" };
const providerLabels: Record<string, string> = { email: "E-Mail", google: "Google", apple: "Apple" };

const profileFields = { freePlus: "atlas_plus_free", closeCircle: "close_circle", supporter: "atlas_supporter" } as const;
type AccessField = keyof typeof profileFields;
type Selection = { activity?: boolean; id: string; label: string; input: "keyboard" | "pointer" };

export function AdminProgressDashboard() {
  const [owner, setOwner] = useState(() => getStoredSession()?.user.id);
  useEffect(() => {
    const sync = () => setOwner(getStoredSession()?.user.id);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    sync();
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return <UserWorkspace key={owner || "signed-out"}/>;
}

function UserWorkspace() {
  const [selected, setSelected] = useState<Selection | null>(()=>{const id=memory("person","");return id?{id,label:"Konto",input:"keyboard"}:null});
  useEffect(()=>remember("person",""),[]);
  const [windowFilters, setWindowFilters] = useState<Filters>(()=>memory("activity",{period:"week"} as Filters));
  useEffect(()=>remember("activity",windowFilters),[windowFilters]);
  const [revision, refresh] = useState(0);
  const open = useCallback<OpenPerson>((person,input) => setSelected({
    id:person.id, label:person.name, input, activity:true
  }),[]);
  const accountWindow:Filters = { period:windowFilters.period,start:windowFilters.start,end:windowFilters.end,includeStaff:true };
  return <>
    <ActivityWorkspace filters={windowFilters} update={setWindowFilters} onPerson={open} paused={!!selected}
      revision={revision} directory={<Directory windowFilters={accountWindow} externalRevision={revision} setSelected={setSelected}/>}/>
    {selected && (
      <AtlasDialog className={styles.detailDialog} label={`Konto von ${selected.label}`} openingInput={selected.input} onDismiss={() => setSelected(null)}>
        {(dismiss) => <PersonDetails selection={selected} onClose={dismiss} onMembershipChange={()=>refresh(n=>n+1)}
          activityFilters={selected.activity ? windowFilters : accountWindow}/>}
      </AtlasDialog>
    )}
  </>;
}

function Directory({windowFilters,externalRevision,setSelected}:{
  windowFilters:Filters;externalRevision:number;setSelected:(v:Selection)=>void
}) {
  const filterKey=JSON.stringify(windowFilters);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(defaultFilters);
  const [people, setPeople] = useState<AdminPerson[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);


  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => current.query === query.trim() ? current : { ...current, query: query.trim(), page: 0 });
    }, 230);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const pending = new AbortController();
    setLoading(true);
    setError("");
    readAdminPeople(filters, pending.signal, JSON.parse(filterKey)).then((result) => {
      if (pending.signal.aborted) return;
      const lastPage = Math.max(0, Math.ceil(result.total / PEOPLE_PAGE_SIZE) - 1);
      if (filters.page > lastPage) {
        setFilters((current) => ({ ...current, page: lastPage }));
        return;
      }
      setPeople(result.people);
      setTotal(result.total);
      setLoading(false);
    }).catch((error: unknown) => {
      if (pending.signal.aborted) return;
      setError(error instanceof Error ? error.message : "Konten konnten nicht geladen werden.");
      setLoading(false);
    });
    return () => pending.abort();
  }, [filters, revision, filterKey, externalRevision]);

  function filter(key: keyof Omit<AdminPeopleFilters, "page" | "query">, value: string) {
    setFilters((current) => ({ ...current, [key]: value, query: query.trim(), page: 0 }));
  }

  return (
    <div className={styles.people}>
      <section className={styles.surface} aria-label="Nutzer:innen suchen und filtern">
        <div className={styles.sectionHeading}>
          <label className={styles.search}>
            <span>Name, E-Mail oder Konto-ID</span>
            <input type="search" className="input" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" maxLength={160} placeholder="Konto suchen" />
          </label>
          <button className="btn-secondary" type="button" disabled={loading} onClick={() => setRevision((value) => value + 1)}>Aktualisieren</button>
        </div>
        <div className={styles.filters}>
          <Filter label="Rolle" value={filters.role} onChange={(value) => filter("role", value)} options={[["all", "Alle Rollen"], ["student", "Nutzer:innen"], ["admin", "Admins"]]} />
          <Filter label="Studienjahr" value={filters.year} onChange={(value) => filter("year", value)} options={[["all", "Alle Studienjahre"], ...years, ["unknown", "Ohne Angabe"]]} />
          <Filter label="E-Mail" value={filters.confirmation} onChange={(value) => filter("confirmation", value)} options={[["all", "Alle Konten"], ["yes", "Bestätigt"], ["no", "Offen"]]} />
          <Filter label="Status" value={filters.circle} onChange={(value) => filter("circle", value)} options={[["all", "Alle Konten"], ["supporter", "ATLAS Supporter*innen"], ["plus_free", "ATLAS+ kostenlos"], ["yes", "Im Close Circle"], ["no", "Ohne Close Circle"]]} />
          <Filter label="Sortieren nach" value={filters.sort} onChange={(value) => filter("sort", value)} options={[["activity", "Letzte Anmeldung"], ["lastActive", "Letzte Aktivität"], ["daysActive", "Aktive Tage"], ["started", "Gestartete Übungen"], ["new", "Neuste Konten"], ["name", "Name"]]} />
        </div>
        <p className={usage.note}>Der Zeitraum gilt für die Aktivitätswerte. Hier bleiben alle Konten einschliesslich Admin- und Testkonten auffindbar.</p>
      </section>

      {error && (
        <div className={styles.inlineNotice} role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={() => setRevision((value) => value + 1)}>Erneut laden</button>
        </div>
      )}

      {!error && (
        <section className={styles.directory} aria-label="Kontenliste" aria-busy={loading}>
          <div className={styles.directoryHead}>
            <h2>Konten</h2>
            <span role="status">{loading ? <Pending label="Konten laden" withinStatus/> : `${number.format(total ?? 0)} Treffer`}</span>
          </div>
          {people.length > 0 ? (
            <ul className={styles.peopleRows}>
              {people.map((person) => (
                <li key={person.id}>
                  <button type="button" className={styles.personRow} disabled={loading} onClick={(event) => setSelected({ id: person.id, label: person.displayName || person.email || "Konto", input: event.detail > 0 ? "pointer" : "keyboard" })}>
                    <span className={styles.identity}>
                      <span aria-hidden="true" className={`${styles.avatar} study-year-color--${person.studyYear ?? "unknown"}`}>{initials(person)}</span>
                      <span><strong>{person.displayName || person.email || "Konto ohne Namen"}</strong>{person.displayName && <small>{person.email}</small>}</span>
                    </span>
                    <span className={styles.rowMeta}><small>Konto</small><span>{person.role === "admin" ? "Admin" : person.studyYear ? `${person.studyYear}. Studienjahr` : "Studienjahr offen"}</span>{person.testAccount && <small>Testkonto</small>}{person.freePlus && <span className={styles.plusLabel}>ATLAS+ kostenlos</span>}{person.supporter && <SupporterBadge />}</span>
                    <span className={styles.rowMeta}><small>E-Mail</small><span className={person.emailConfirmedAt ? styles.confirmed : styles.pending}>{person.emailConfirmedAt ? "Bestätigt" : person.email ? "Offen" : "Ohne E-Mail"}</span></span>
                    <span className={styles.rowMeta}>
                      {filters.sort==="daysActive" || filters.sort==="started" ? <>
                        <small>{filters.sort==="started"?"Gestartete Übungen":"Aktive Tage"}</small>
                        <span>{(filters.sort==="started"?person.started:person.daysActive)??"–"}</span></> :
                        filters.sort==="lastActive" ? <><small>Letzte Aktivität</small><span>{formatDate(person.lastActive??null)}</span></> :
                        <><small>Letzte Anmeldung</small><span>{formatDate(person.lastSignInAt)}</span></>}
                    </span>
                    <AtlasIcon className={styles.personArrow} name="chevronRight" size={17} />
                  </button>
                </li>
              ))}
            </ul>
          ) : !loading && <p className={styles.emptyState}>Für diese Suche wurden keine Konten gefunden.</p>}
          {total !== null && total > PEOPLE_PAGE_SIZE && (
            <div className={styles.pagination}>
              <button className="btn-secondary" disabled={loading || filters.page === 0} type="button" onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>Zurück</button>
              <span>Seite {filters.page + 1} von {Math.ceil(total / PEOPLE_PAGE_SIZE)}</span>
              <button className="btn-secondary" disabled={loading || (filters.page + 1) * PEOPLE_PAGE_SIZE >= total} type="button" onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Weiter</button>
            </div>
          )}
        </section>
      )}

    </div>
  );
}

function PersonDetails({ selection, onClose, onMembershipChange, activityFilters }: {
  activityFilters: Filters;
  selection: Selection;
  onClose: (event?: { detail: number }) => void;
  onMembershipChange: () => void;
}) {
  const [activity, setActivity] = useState(!!selection.activity);
  const preview = useProfilePreview(selection.id);
  const [person, setPerson] = useState<AdminPersonDetail | null>(null);
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const pending = new AbortController();
    setError("");
    readAdminPerson(selection.id, pending.signal).then((result) => {
      if (pending.signal.aborted) return;
      if (result) setPerson(result);
      else setError("Dieses Konto ist nicht mehr verfügbar.");
    }).catch((error: unknown) => {
      if (!pending.signal.aborted) setError(error instanceof Error ? error.message : "Kontodetails konnten nicht geladen werden.");
    });
    return () => pending.abort();
  }, [revision, selection.id]);

  useEffect(() => {
    if (!person?.learning.recent.length) return;
    let active = true;
    loadAssessmentSummaries().then((loaded) => {
      if (active) setTitles(new Map(loaded.flatMap(({ assessment }) => assessment ? [[assessment.id, assessment.title]] : [])));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [person?.learning.recent.length]);

  async function toggleMembership(field: AccessField) {
    if (!person || saving || preview.busy || typeof person[field] !== "boolean") return;
    const enabled = !person[field];
    const effect=field==="closeCircle"?"Kostenloser Zugang und Zutritt während Wartungsarbeiten":field==="freePlus"?"Kostenloser ATLAS+ Zugang bis zum Widerruf":"Supporter-Herz am Konto";
    if(!confirm((person.displayName||person.email)+" · "+effect+" "+(enabled?"aktivieren":"entfernen")+"? Bezahlte Semester und persönliche Altfragen-Freigabe bleiben unverändert."))return;
    setSaving(true);
    setMessage("");
    try {
      await setProfileAccess(person.id, profileFields[field], enabled);
      setPerson({ ...person, [field]: enabled });
      onMembershipChange();
      if (field === "supporter") {
        setMessage(enabled ? "Supporter-Badge aktiviert." : "Supporter-Badge entfernt.");
      } else if (field === "freePlus") {
        setMessage(enabled ? "ATLAS+ kostenlos freigeschaltet." : "Gratiszugang aufgehoben. Bezahlte Semester bleiben gültig.");
      } else {
        setMessage(enabled ? "Close Circle aktiviert." : "Close Circle entfernt.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Die Freigabe konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  async function changeTestAccount() {
    if (!person || saving || preview.busy) return;
    setSaving(true);
    try {
      await setActivityTestAccount(person.id,!person.testAccount);
      setPerson({...person,testAccount:!person.testAccount});
      setMessage(person.testAccount ? "Kennzeichnung entfernt." : "Als Testkonto markiert.");
      onMembershipChange();
    } catch { setMessage("Die Kennzeichnung konnte nicht gespeichert werden."); }
    finally { setSaving(false); }
  }

  if (preview.active) {
    return <PreviewPanel snapshot={preview.active} remaining={preview.remaining} onEnd={preview.end} />;
  }

  return (
    <>
      <header className={styles.detailHeader}>
        <div><h2>{selection.label}</h2><p>{person?.email}</p></div>
        <button className={styles.closeDetail} type="button" onClick={onClose} aria-label="Kontodetails schliessen"><AtlasIcon name="x" size={20} /></button>
      </header>
      <nav className={usage.profileNav} aria-label="Kontodetails">
        <button type="button" aria-pressed={!activity} onClick={()=>setActivity(false)}>Konto</button>
        <button type="button" aria-pressed={activity} onClick={()=>setActivity(true)}>Aktivität</button>
      </nav>
      {error ? (
        <div className={styles.inlineNotice} role="alert">
          <span>{error}</span><button type="button" className="btn-secondary" onClick={() => setRevision((value) => value + 1)}>Erneut laden</button>
        </div>
      ) : !person ? (
        <Pending shape="list" label="Kontodetails laden"/>
      ) : activity ? (
        <PersonActivity id={person.id} filters={activityFilters} titles={titles}/>
      ) : (
        <div className={styles.detailSections}>
          {person.role === "student" && <div className={styles.previewLaunch}>
            <div>
              <button aria-busy={preview.busy} type="button" className="btn-secondary" ref={preview.trigger}
                disabled={saving || preview.busy} onClick={preview.open}>
                <AtlasIcon name="user" size={17} />
                <ActionLabel busy={preview.busy}>Als Nutzer:in ansehen</ActionLabel>
              </button>
              <small>Nur lesen · 15 Minuten · Zugriff wird protokolliert</small>
            </div>
            {preview.message && <p role="status">{preview.message}</p>}
          </div>}
          <section className={styles.detailSection} aria-labelledby="person-account">
            <h3 id="person-account">Konto und Anmeldung</h3>
            <dl className={styles.detailsGrid}>
              <Fact label="Registriert" value={formatDate(person.createdAt)} />
              <Fact label="Letzte Anmeldung" value={formatDate(person.lastSignInAt)} />
              <Fact label="E-Mail bestätigt" value={person.emailConfirmedAt ? formatDate(person.emailConfirmedAt) : "Offen"} />
              <Fact label="Anmeldearten" value={person.providers.map((item) => providerLabels[item] ?? item).join(", ") || "–"} />
              <Fact label="Passwort hinterlegt" value={person.hasPassword ? "Ja" : "Nein"} />
              <Fact label="Studienjahr" value={person.studyYear ? `${person.studyYear}. Jahr` : "Ohne Angabe"} />
              <Fact label="Konto-ID" value={person.id} />
            </dl>
          </section>

          <section className={styles.detailSection} aria-labelledby="person-access">
            <h3 id="person-access">Zugang und Freigaben</h3>
            <p className={styles.detailStatus}>{person.role==="admin"?"Administration mit Altfragenzugriff.":person.altfragenStatus==="approved"?"Geschützte Altfragen sind persönlich freigegeben.":"Geschützte Altfragen brauchen eine persönliche Freigabe."} Der EKP-Selbsttest bleibt mit Konto verfügbar.</p>
            <p className={styles.detailStatus}>{person.closeCircle?"Close Circle gewährt kostenlosen Zugang und Zutritt während der Wartung.":person.freePlus?"ATLAS+ ist für dieses Konto kostenlos.":"Semesterzugang gemäss bezahlten Bestellungen."} Supporter- und Teststatus ändern keine Zugriffsrechte.</p>
            <div aria-busy={saving}>
              {typeof person.testAccount === "boolean" && <AccessSwitch name="Testkonto"
                description="In der Nutzungsstatistik standardmässig ausgeblendet. Die Zugriffsrechte bleiben gleich."
                checked={person.testAccount} disabled={saving || preview.busy} onToggle={()=>void changeTestAccount()} />}
              <AccessSwitch name="ATLAS Supporter*in" description="Zeigt das blaue Herz im Profil und am Desktop. Die Zugriffsrechte bleiben gleich."
                checked={person.supporter} disabled={saving || preview.busy} onToggle={() => void toggleMembership("supporter")} />
              <AccessSwitch name="ATLAS+ kostenlos" description="Gilt bis zum Widerruf. Altfragen brauchen eine separate Freigabe."
                checked={person.freePlus} disabled={saving || preview.busy} onToggle={() => void toggleMembership("freePlus")} />
              <AccessSwitch name="Close Circle" description="Enthält kostenlosen Zugang und Zugriff während Wartungsarbeiten."
                checked={person.closeCircle} disabled={saving || preview.busy} onToggle={() => void toggleMembership("closeCircle")} />
            </div>
            <PersonalThanksEditor key={person.id} person={person} />
            {(saving || message) && <p className={styles.detailStatus} role="status">{saving ? <Pending label="Änderung speichern" withinStatus/> : message}</p>}
            <dl className={styles.detailsGrid}>
              <Fact label="Rolle" value={person.role === "admin" ? "Admin" : "Nutzer:in"} />
              <Fact label="Altfragen" value={person.altfragenStatus ? accessLabels[person.altfragenStatus] : "Keine Anfrage"} />
              {person.altfragenUpdatedAt && <Fact label="Altfragen zuletzt bearbeitet" value={formatDate(person.altfragenUpdatedAt)} />}
              <Fact label="Hinweis FS 2027" value={person.noticeConfirmed ? "Bestätigung gespeichert" : "Keine Bestätigung erfasst"} />
            </dl>
            {person.semesterOrders.length ? (
              <ul className={styles.orders} aria-label="Semesterzugänge">
                {person.semesterOrders.map((order) => <li key={order.semester}><strong>{order.semester}</strong><span>{orderLabels[order.status]}</span></li>)}
              </ul>
            ) : <p className={styles.detailStatus}>Keine Semesterbestellungen erfasst.</p>}
          </section>

          <AdminDownloadHistory key={person.id} personId={person.id} />

          <section className={styles.detailSection} aria-labelledby="person-learning">
            <div className={styles.sectionHeading}>
              <div><h3 id="person-learning">Synchronisierter Lernfortschritt</h3><p>Letzte Synchronisierung {formatDate(person.learning.lastSyncAt)}</p></div>
            </div>
            <dl className={styles.detailsGrid}>
              <Fact label="Kataloge" value={number.format(person.learning.catalogs)} />
              <Fact label="Versuche gespeichert" value={number.format(person.learning.attempts)} />
              <Fact label="Fragen gesehen" value={number.format(person.learning.seen)} />
              <Fact label="Offene Übungen" value={number.format(person.learning.activeSessions)} />
            </dl>
            {person.learning.recent.length > 0 && (
              <ul className={styles.recent} aria-label="Zuletzt synchronisierte Kataloge">
                {person.learning.recent.map((item) => (
                  <li key={item.assessmentId}>
                    <div><strong>{titles.get(item.assessmentId) || item.assessmentId}</strong><small>{item.lastAttemptAt ? `Letzter Versuch ${formatDate(item.lastAttemptAt)}` : `Synchronisiert ${formatDate(item.updatedAt)}`}</small></div>
                    <div><span>{number.format(item.attempts)} Versuche · {number.format(item.seen)} gesehen</span><small>Zuletzt {formatScore(item.lastScore)} · Bestwert {formatScore(item.bestScore)}</small></div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function Filter({ label, value, options, onChange }: {
  label: string; value: string; options: ReadonlyArray<readonly [string, string]>; onChange: (value: string) => void;
}) {
  return (
    <label><span>{label}</span><select className="input" onChange={(event) => onChange(event.target.value)} value={value}>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select></label>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function formatDate(value: string | null) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? date.format(timestamp) : "–";
}

function formatScore(value: number | null) {
  return value === null ? "–" : `${value}%`;
}

function AccessSwitch({ name, description, checked, disabled, onToggle }: {
  name: string; description: string; checked: boolean; disabled: boolean; onToggle: () => void;
}) {
  return (
    <div className={styles.accessRow}>
      <div>
        <strong>{name}</strong>
        <p>{typeof checked === "boolean" ? description : "Status nicht verfügbar. Bitte lade das Konto neu."}</p>
      </div>
      <label className="admin-switch">
        <input type="checkbox" role="switch" aria-label={name} checked={checked === true}
          disabled={disabled || typeof checked !== "boolean"} onChange={onToggle} />
        <span aria-hidden="true" />
      </label>
    </div>
  );
}

function initials(person: AdminPerson) {
  const words = person.displayName.trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (person.displayName || person.email || "?").slice(0, 2)).toUpperCase();
}
