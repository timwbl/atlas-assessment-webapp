"use client";
import { useState } from "react";
import { exams } from "@/lib/examCountdown";
import { semesterTitle } from "@/lib/summaryDownloads";
import { SALE_START, SALE_END } from "@/lib/christmasOffer";
import { zurich } from "@/lib/editorial/time";
import { identity, type Data, type ListResult } from "@/lib/editorial/model";
import type { AssessmentReview } from "@/lib/assessmentReviews";
import { api, go, number, remember, stamp, Status, useRead, Warnings } from "./client";
import s from "./Desk.module.css";

type System = {
  billing: "off" | "test" | "live";
  enabled: boolean;
  plus: boolean;
  semester: string;
  at: string;
  fixture: boolean;
};
const groups: Record<string, string> = {
  paid: "Bezahlt",
  pending: "Ausstehend",
  refunded: "Erstattet",
  running: "Aktiv",
  completed: "Abgeschlossen",
  waiting: "Geplant",
  missed: "Zeitfenster verpasst",
  cancelled: "Aufgehoben",
  conflict: "Konflikt",
  processing: "In Bearbeitung",
  reversing: "Erstattung läuft",
  open: "Offen",
  creating: "Reservierung läuft",
};
const date = (ts: number) => (Number.isFinite(ts) ? stamp(new Date(ts).toISOString()) : "–");
export function ServiceOverview() {
  const content = useRead<{ data: Data }>({ op: "overview" }),
    config = useRead<System>({ op: "system" }),
    d = content.data?.data,
    c = config.data;
  return (
    <div className={s.root}>
      <div className={s.bar}>
        <h2>Betriebszustand</h2>
        <button
          className={s.link}
          onClick={() => {
            content.refresh();
            config.refresh();
          }}
        >
          Erneut prüfen
        </button>
      </div>
      <Status value={content} />
      <Status value={config} />
      <Warnings items={d?.warnings} />
      <div className={s.dashboard}>
        <section className={s.surface}>
          <h3>Quellen und Dienste</h3>
          <p>Erfolgreich geladene Kataloge · {stamp(d?.time)}</p>
          {["Übung", "Altfrage", "EKP-Prüfung", "EKP-Selbsttest"].map((k) => {
            const sets = d?.sets.filter((x) => x.kind === k);
            return (
              <button
                key={k}
                className={s.rule}
                disabled={!sets?.length}
                onClick={() => go("quality", { view: "all", kind: k })}
              >
                <b>{k}</b>
                <span>
                  {sets?.length
                    ? sets.filter((x) => x.active).length +
                      " / " +
                      sets.length +
                      " aktiv · " +
                      number(sets.reduce((n, x) => n + x.size, 0)) +
                      " Fragen"
                    : "–"}
                </span>
              </button>
            );
          })}
          <p>Fragenmeldungen · {d?.reportsAvailable ? number(d.reports) + " offen" : "–"}</p>
          <p>Antwortaggregat · {d?.statsAvailable ? "Abfrage erfolgreich" : "–"}</p>
          <button className={s.link} onClick={() => go("import")}>
            Sets und Importprüfung öffnen
          </button>
        </section>
        <section className={s.surface}>
          <h3>Funktionsschalter · {stamp(c?.at)}</h3>
          {c && (
            <>
              <strong>{c.fixture ? "Isolierte Testdaten" : c.semester}</strong>
              <p>Redaktion · {c.enabled ? "aktiv" : "Lesezugriff"}</p>
              <p>Abrechnung · {c.billing === "off" ? "aus" : c.billing === "test" ? "Test" : "Live"}</p>
              <p>ATLAS+ · {c.plus ? "aktiv" : "inaktiv"}</p>
            </>
          )}
          <p>
            Aktivitätsmodul ·{" "}
            {process.env.NEXT_PUBLIC_ATLAS_ACTIVITY === "1" ? "im Build aktiv" : "im Build aus"}
          </p>
          <p>Hinweis FS 2027 ab {date(Date.parse(process.env.NEXT_PUBLIC_ATLAS_SEMESTER_NOTICE_FROM || ""))}</p>
          <p>
            Weihnachtsvorverkauf · {date(SALE_START)} bis {date(SALE_END)} Uhr
          </p>
          <small>
            Zeitzone Europe/Zurich. Diese Einstellungen kommen aus dem Build oder der Serverkonfiguration.
            Änderungen benötigen eine Freigabe im Betrieb.
          </small>
          <button className={s.link} onClick={() => go("campaigns")}>
            Bestellungen und Aktionen prüfen
          </button>
        </section>
      </div>
      <details className={s.surface}>
        <summary>Hinterlegte Prüfungstermine</summary>
        {Object.entries(exams).flatMap(([year, terms]) =>
          Object.entries(terms).map(([term, value]) => (
            <p className={s.bar} key={year + term}>
              <b>
                J{year.slice(-1)} · {term.toUpperCase()} {value?.label}
              </b>
              <span>{value?.date.split("-").reverse().join(".")}</span>
            </p>
          )),
        )}
        <small>Quelle ist der ATLAS-Prüfungskalender im Code. Nur hinterlegte Termine sind aufgeführt.</small>
      </details>
    </div>
  );
}
type Ledger = {
  live: boolean;
  sold: number;
  reserved: number;
  remaining: number;
  refunds: number;
  issues: { person?: string; slot: number; issue: string; order?: string; state: string }[];
  orders: { semester: string; status: string; total: number }[];
};
export function Campaigns() {
  const result = useRead<Ledger[]>({ op: "operations", task: "orders" });
  return (
    <div className={s.root}>
      <div className={s.bar}>
        <h2>Bestellungen und Semesterzugang</h2>
        <button className={s.link} onClick={result.refresh}>
          Aktualisieren
        </button>
      </div>
      <Status value={result} />
      <p>Abgleich der gespeicherten Buchungen. Zahlungen und Rückerstattungen werden hier nicht ausgelöst.</p>
      <div className={s.dashboard}>
        {result.data?.map((row) => (
          <section key={String(row.live)} className={s.surface}>
            <h3>{row.live ? "Live" : "Test"} · Weihnachtsaktion FS 2027</h3>
            <p>
              {row.sold} Verkäufe · {row.reserved} reserviert · {row.remaining} verfügbar
            </p>
            <p>
              Erstattet CHF {(row.refunds / 100).toFixed(2)} · Erstattete Käufe belegen den Platz weiterhin.
            </p>
            <h3>Semesterbestellungen</h3>
            {row.orders.map((o) => (
              <p className={s.bar} key={o.semester + o.status}>
                <span>
                  {o.semester} · {groups[o.status]}
                </span>
                <b>{o.total}</b>
              </p>
            ))}
            {!row.orders.length && <p>Keine Buchungen vorhanden.</p>}
            <h3>{row.issues.length} Abweichungen</h3>
            {row.issues.map((x) => (
              <div key={x.slot} className={s.warning}>
                <b>
                  Platz {x.slot} · {x.issue}
                </b>
                <p>
                  Aktion · {groups[x.state]} · Bestellung · {groups[x.order || ""] || "–"}
                </p>
                {x.person && (
                  <button
                    className={s.link}
                    onClick={() => {
                      remember("person", x.person);
                      go("users/manage");
                    }}
                  >
                    Konto und Freigaben prüfen
                  </button>
                )}
              </div>
            ))}
            <small>
              Bei Abweichungen zuerst den Zahlungsstatus und die bestehende Verarbeitung der Zahlungsereignisse
              prüfen. Ein Gratiszugang bleibt eine eigene Entscheidung.
            </small>
          </section>
        ))}
      </div>
    </div>
  );
}
export function LinkAudit() {
  const [shown, toggle] = useState(false);
  const result = useRead<{ total: number; missing: { id: string; code: string; title: string }[] }>(
    shown ? { op: "operations", task: "links" } : null,
  );
  return (
    <div className={s.root}>
      <details className={s.surface} onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>Verweise auf Unterlagen prüfen</summary>
        <Status value={result} />
        {result.data && (
          <>
            <p>
              {result.data.missing.length} von {result.data.total} Verweisen ohne zugehörigen Eintrag
            </p>
            {result.data.missing.map((v, i) => (
              <button key={i} className={s.link} onClick={() => go("quality", { view: "all", id: v.id })}>
                {v.code} · {v.title} öffnen
              </button>
            ))}
            <small>Ein Testdownload prüft zusätzlich die Datei und den Zugriff des angemeldeten Kontos.</small>
          </>
        )}
      </details>
    </div>
  );
}
type History = {
  missing?: boolean;
  at: string;
  scheduled: boolean;
  canSchedule?: boolean;
  inline: boolean;
  versions: {
    id: number;
    version?: string;
    title: string;
    at: string;
    semester: string;
    file?: string;
    rating?: number;
    description?: string;
    block: string;
  }[];
  plans: { id: number; start: string; end: string; reason: string; state: string }[];
};
export function AssetVersions({
  id,
  area,
  audience,
  refresh,
}: {
  id: string;
  area: "download" | "recommendation";
  audience: string;
  refresh: () => void;
}) {
  const [shown, toggle] = useState(false),
    [choice, choose] = useState(0),
    [start, begin] = useState(""),
    [end, finish] = useState(""),
    [reason, explain] = useState(""),
    [status, say] = useState(""),
    [busy, wait] = useState(false);
  const data = useRead<History>(shown ? { op: "operations", task: "versions", params: { area, id } } : null),
    result = data.data;
  const v = result?.versions?.find((x) => x.id === choice) || result?.versions?.[0];
  async function apply(task: string, plan?: number) {
    if (
      !confirm(
        (task === "cancel"
          ? "Zeitfenster aufheben und bei laufendem Plan die frühere Fassung einsetzen"
          : task === "restore"
            ? "Frühere Fassung jetzt wiederherstellen"
            : result?.scheduled
              ? "Diese Fassung zeitlich begrenzt einsetzen"
              : "Minütliche Zeitsteuerung für ATLAS aktivieren und diese Fassung zeitlich begrenzt einsetzen") +
          " · " +
          audience +
          "?",
      )
    )
      return;
    wait(true);
    say("");
    try {
      const saved = await api<{ saved: boolean }>({
        op: "operations",
        task,
        params: {
          area,
          id,
          expected: result?.at,
          plan,
          version: v?.id,
          reason,
          startClock: task === "plan" && !result?.scheduled && !!result?.canSchedule,
          start: zurich(start),
          end: zurich(end),
        },
      });
      if (!saved.saved) throw Error("Eintrag fehlt.");
      say("Gespeichert");
      choose(0);
      data.refresh();
      refresh();
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className={s.root}>
      <details className={s.block} onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>Versionen und Planung</summary>
        <p>{audience}</p>
        <Status value={data} />
        {status && <p role="status">{status}</p>}
        {result?.missing ? (
          <small>Kein gespeicherter Eintrag.</small>
        ) : (
          result && (
            <>
              <p>Aktuell seit {stamp(result.at)}. Verlauf der letzten 30 Tage.</p>
              {result.plans.map((p) => (
                <div key={p.id}>
                  <b>
                    {groups[p.state] || p.state} · {stamp(p.start)} – {stamp(p.end)} Uhr
                  </b>
                  <p>{p.reason}</p>
                  {["waiting", "running"].includes(p.state) && (
                    <button className={s.link} disabled={busy} onClick={() => void apply("cancel", p.id)}>
                      Zeitfenster aufheben
                    </button>
                  )}
                </div>
              ))}
              {result.inline ? (
                <p>Eingebettete Altdatei. Kein sicherer Versionswechsel ohne eigenen Speicherpfad.</p>
              ) : v ? (
                <div className={s.form}>
                  <select
                    aria-label="Frühere Version"
                    value={v.id}
                    onChange={(e) => choose(Number(e.target.value))}
                  >
                    {result.versions.map((x) => (
                      <option key={x.id} value={x.id}>
                        {stamp(x.at)} · {x.version || x.title}
                      </option>
                    ))}
                  </select>
                  <p>
                    <b>{v.title}</b> · {semesterTitle(v.semester)} · {v.block}
                  </p>
                  <p>
                    {v.file || v.rating + " / 10"} · {v.description}
                  </p>
                  <button className={s.soft} disabled={busy} onClick={() => void apply("restore")}>
                    Fassung wiederherstellen
                  </button>
                  {result.scheduled || result.canSchedule ? (
                    <>
                      <label>
                        Start in Zürich
                        <input type="datetime-local" value={start} onChange={(e) => begin(e.target.value)} />
                      </label>
                      <label>
                        Ende in Zürich
                        <input type="datetime-local" value={end} onChange={(e) => finish(e.target.value)} />
                      </label>
                      <label>
                        Grund
                        <input value={reason} onChange={(e) => explain(e.target.value)} />
                      </label>
                      <small>
                        {!result.scheduled && "Mit dem ersten Zeitfenster aktivierst du die minütliche Prüfung der geplanten Fassungen und die Bereinigung des Verlaufs. "}
                        Danach gilt wieder die heutige Fassung. Bei einer zwischenzeitlichen Änderung bleibt
                        diese erhalten.
                      </small>
                      <button
                        className={s.primary}
                        disabled={
                          busy ||
                          !reason.trim() ||
                          !(
                            Date.parse(zurich(start)) > Date.now() &&
                            Date.parse(zurich(end)) > Date.parse(zurich(start))
                          )
                        }
                        onClick={() => void apply("plan")}
                      >
                        Zeitfenster bestätigen
                      </button>
                    </>
                  ) : (
                    <small>Die Zeitsteuerung ist in dieser Umgebung nicht aktiv.</small>
                  )}
                </div>
              ) : (
                <small>Noch keine frühere Fassung im Verlauf.</small>
              )}
            </>
          )
        )}
      </details>
    </div>
  );
}
export function Comments({ id, q }: { id: string; q: string }) {
  const [shown, toggle] = useState(false);
  const result = useRead<{ approved: boolean; rating: number; comment: string; at: string; q?: string }[]>(
    shown ? { op: "operations", task: "comments", params: { id } } : null,
  );
  return (
    <details className={s.block} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Kommentare zum Set</summary>
      <Status value={result} />
      {result.data?.length === 0 && <p>Keine Kommentare zu diesem Set.</p>}
      {result.data?.map((x, i) => (
        <div key={i}>
          <b>
            {x.q === q ? "Zu dieser Frage" : x.q ? "Andere Frage" : "Gesamtes Set"} · {x.rating}/5
          </b>
          <p>{x.comment}</p>
          <small>
            {stamp(x.at)} · {x.approved ? "Freigegeben" : "In Prüfung"}
          </small>
        </div>
      ))}
      <button
        className={s.link}
        onClick={() => {
          remember("review-set", id);
          go("reviews");
        }}
      >
        Kommentare moderieren
      </button>
    </details>
  );
}
export function LinkComment({ review: r }: { review: AssessmentReview }) {
  const [shown, toggle] = useState(false),
    [q, select] = useState(""),
    [status, say] = useState(""),
    [busy, wait] = useState(false);
  const result = useRead<ListResult>(
    shown ? { op: "list", filters: { view: "all", id: r.assessmentId, sort: "index" }, all: true } : null,
  );
  const keys = result.data?.matched || [];
  async function link() {
    wait(true);
    try {
      await api({
        op: "operations",
        task: "link",
        params: { review: r.id, id: r.assessmentId, question: q, expected: r.updatedAt },
      });
      if (q) go("quality", { view: "all", id: r.assessmentId }, identity(r.assessmentId, q));
      else say("Verknüpfung aufgehoben.");
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className={s.root}>
      <details className={s.block} onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>Set und Frage zuordnen</summary>
        <Status value={result} />
        <button className={s.link} onClick={() => go("quality", { view: "all", id: r.assessmentId })}>
          Set öffnen
        </button>
        {keys.length > 0 && (
          <div className={s.line}>
            <select aria-label="Frage zum Kommentar" value={q} onChange={(e) => select(e.target.value)}>
              <option value="">Gesamtes Set</option>
              {keys.map((k, i) => (
                <option key={k} value={JSON.parse(k)[2]}>
                  Frage {i + 1} · {result.data?.rows[i]?.stem.slice(0, 45) || JSON.parse(k)[2]}
                </option>
              ))}
            </select>
            <button className={s.soft} disabled={busy} onClick={() => void link()}>
              {q ? "Verknüpfen und prüfen" : "Zuordnung aufheben"}
            </button>
          </div>
        )}
        {status && <p role="status">{status}</p>}
      </details>
    </div>
  );
}
