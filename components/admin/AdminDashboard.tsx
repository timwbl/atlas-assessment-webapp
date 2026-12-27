"use client";
import { Pending } from "@/components/ui/Pending";
import { useEffect, useState } from "react";
import { ChevronRight, ArrowRight, RotateCw, Clock3 } from "lucide-react";
import { ensureSession } from "@/lib/supabaseClient";
import { readAdminOverview, type AdminOverview } from "@/lib/adminInsights";
import type { Data, Row } from "@/lib/editorial/model";
import { labels, identity } from "@/lib/editorial/model";
import { inSale, SALE_CAPACITY } from "@/lib/christmasOffer";
import { useReport } from "./activity/shared";
import { UsageChart } from "./activity/UsageChart";
import { DetailSheet } from "./activity/People";
import type { Metric, Drill, Period } from "@/lib/activity/reports";
import { age, go, number as fmt, remember, stamp, Status, useRead, Warnings } from "./editorial/client";
import type { AdminView } from "./AdminWorkspace";
import styles from "./AdminConsole.module.css";
import u from "./activity/Activity.module.css";
import s from "./editorial/Desk.module.css";
const number = new Intl.NumberFormat("de-CH");
type Dashboard = {
  fixture?: boolean;
  checked: number;
  backlog: number;
  data: Data;
  tasks: Row[];
  urgent: number;
  reports: number;
  reported: number;
  pending: number;
};
export function AdminDashboard({ onNavigate }: { onNavigate: (view: AdminView) => void }) {
  const [period, setPeriod] = useState<Period>("week"),
    [year, setYear] = useState(""),
    [metric, setMetric] = useState<Metric>("concurrent"),
    [drill, setDrill] = useState<Drill>();
  const [revision, bump] = useState(0),
    [stats, setStats] = useState<AdminOverview>(),
    [maintenance, setMaintenance] = useState<boolean>();
  const [info, explain] = useState("");
  const filters = { period, year: year?.replace("J", "") || undefined };
  const usage = useReport("overview", filters, 120000, !!drill);
  const desk = useRead<Dashboard>({ op: "overview", filters: { year } });
  const d = desk.data,
    data = d?.data,
    live = usage.data?.headline ? usage.data : undefined;
  const update = () => {
    desk.refresh();
    usage.refresh();
    bump((n) => n + 1);
  };
  useEffect(() => {
    const controller = new AbortController();
    void readAdminOverview(controller.signal)
      .then(setStats)
      .catch(() => setStats(undefined));
    void ensureSession()
      .then((session) =>
        fetch("/api/admin/settings/maintenance", {
          cache: "no-store",
          headers: { Authorization: "Bearer " + session?.access_token },
          signal: controller.signal,
        }),
      )
      .then(async (r) => (r.ok ? (await r.json()).enabled : undefined))
      .then(setMaintenance)
      .catch(() => setMaintenance(undefined));
    return () => controller.abort();
  }, [revision]);
  function open(view: string, key = "", group = year) {
    go("quality", { view, year: group }, key);
  }
  const list = [
    [
      "Jetzt aktiv",
      live?.coverage ? live.headline.now : null,
      "Live",
      "Eindeutige aktive Konten im Präsenzfenster von höchstens 75 Sekunden. Anmeldung und Sync zählen nicht.",
      () => {
        remember("activity", filters);
        go("users/live");
      },
    ],
    [
      "Heute aktiv",
      live?.coverage ? live.headline.day : null,
      "Seit Mitternacht",
      "Eindeutige aktive Konten am heutigen Zürcher Kalendertag.",
      () =>
        live && setDrill({ metric: "active", label: "Heute aktiv", from: live.headline.dayStart, to: live.to }),
    ],
    [
      "Runden gestartet",
      live?.coverage ? live.series.starts : null,
      period === "week" ? "7 Tage" : period === "today" ? "Heute" : "30 Tage",
      "Eine Runde je Konto und Rundenkennung. Fortsetzungen zählen nicht als neuer Start.",
      () => live && setDrill({ metric: "starts", label: "Runden gestartet", from: live.from, to: live.to }),
    ],
    [
      "Offene Fragenmeldungen",
      data?.reportsAvailable ? d?.reports : null,
      data?.reportsAvailable ? fmt(d?.reported) + " Fragen" : "Keine Daten",
      "Einzelne offene Meldungen zu zugeordneten Fragen. Pro Konto und Originalfrage zählt die letzte Meldung.",
      () => open("reports"),
    ],
    [
      "Dringend prüfen",
      d?.urgent,
      "Priorität 1 und 2",
      "Eindeutige offene Fragen mit Priorität 1 oder 2. Schlüssel, Unklarheit, fehlende Abbildung oder belastbares Warnsignal.",
      () => open("urgent"),
    ],
    [
      "Offene Freigaben",
      d?.pending,
      "Geänderte Fragen",
      "Eindeutige Fragen mit gespeichertem, noch nicht veröffentlichtem Entwurf. Auch blockierte Fassungen zählen.",
      () => open("pending"),
    ],
  ] as const;
  const yearRows = data?.years || [];
  const filteredYears = yearRows.filter((y) => !year || y.year === year);
  const quality = year ? filteredYears[0]?.open : data?.open;
  return (
    <div className={s.root}>
      <div className={s.bar}>
        <div className={s.line}>
          <label className={s.select}>
            <select value={period} aria-label="Zeitraum" onChange={(e) => setPeriod(e.target.value as Period)}>
              <option value="today">Heute</option>
              <option value="week">Letzte 7 Tage</option>
              <option value="month">Letzte 30 Tage</option>
            </select>
          </label>
          <select value={year} aria-label="Studienjahr" onChange={(e) => setYear(e.target.value)}>
            <option value="">Alle Studienjahre</option>
            {yearRows.map((y) => (
              <option key={y.year} value={y.year}>
                {y.year}
              </option>
            ))}
          </select>
          <button className={s.link} aria-label="Aktualisieren" onClick={update}>
            <RotateCw size={16} />
            {data ? (d?.fixture ? "Testdaten · " : "Bestand ") + stamp(data.time) : "Aktualisieren"}
          </button>
        </div>
        <button
          disabled={!d?.tasks.length}
          className={s.primary}
          onClick={() => open("open", d?.tasks[0]?.key)}
        >
          Nächsten Fall prüfen <ArrowRight size={17} />
        </button>
      </div>
      {maintenance && (
        <button className={s.warning} onClick={() => onNavigate("settings")}>
          Wartungsmodus ist aktiv · System öffnen
        </button>
      )}
      <Warnings items={data?.warnings} />
      {(desk.pending || desk.error) && <Status value={desk} />}
      {usage.error && (
        <div role="alert" className={s.warning}>
          Aktivitätsdaten fehlen oder sind veraltet. <button onClick={usage.refresh}>Wiederholen</button>
        </div>
      )}
      <section className={s.metrics} aria-label="Kennzahlen">
        {list.map(([name, value, sub, definition, action], i) => (
          <div key={name}>
            <button onClick={action} disabled={value == null}>
              <span>{name}</span>
              <strong data-warn={i === 4 && !!value}>{fmt(value)}</strong>
              <small>
                {sub}
                <ChevronRight size={13} />
              </small>
            </button>
            <button
              className={s.definition}
              aria-label={"Definition " + name}
              onClick={() =>
                explain(
                  info.startsWith(name)
                    ? ""
                    : name +
                        " · " +
                        definition +
                        " " +
                        (i < 3
                          ? "Aktivität · " +
                            (i === 0
                              ? "Live"
                              : stamp(i === 1 ? live?.headline?.dayStart : live?.from) +
                                " bis " +
                                stamp(live?.to)) +
                            " · Stand " +
                            stamp(live?.now)
                          : "Redaktionsbestand · " +
                            fmt(
                              yearRows.filter((y) => !year || y.year === year).reduce((n, y) => n + y.total, 0),
                            ) +
                            " geladene Fragen · " +
                            stamp(data?.time)),
                )
              }
            >
              i
            </button>
          </div>
        ))}
      </section>
      {info && <p className={s.info}>{info}</p>}
      <div className={s.dashboard}>
        <section className={s.surface}>
          <div className={s.bar}>
            <h2>Jetzt prüfen</h2>
            <button className={s.link} onClick={() => open("open")}>
              Arbeitsliste <ChevronRight size={15} />
            </button>
          </div>
          {d?.tasks?.slice(0, 5).map((r) => (
            <button className={s.task} key={r.key} onClick={() => open("open", r.key)}>
              <b data-rank={r.priority}>P{r.priority}</b>
              <span>
                <strong>{r.reason}</strong>
                <small>
                  {r.year} · {r.code} · Nr. {r.index + 1} ·{" "}
                  {r.count
                    ? r.count + (r.count === 1 ? " Meldung" : " Meldungen")
                    : r.flags.length + " Hinweise"}
                </small>
              </span>
              <small>{r.first ? age(r.first) : "–"}</small>
              <ChevronRight size={16} />
            </button>
          ))}
          {d && !d.tasks.length && <p>Keine offenen Fälle in der Auswahl.</p>}
          <div className={s.bar}>
            <button className={s.link} onClick={() => onNavigate("requests")}>
              Altfragen-Anfragen · {fmt(stats?.pendingRequests)}
            </button>
            <button className={s.link} onClick={() => onNavigate("reviews")}>
              Kommentare · {fmt(stats?.pendingReviews)}
            </button>
          </div>
        </section>
        <section className={s.surface}>
          <div className={s.bar}>
            <div>
              <h2>Lernaktivität</h2>
              <small>Messstand {stamp(live?.now)} · Zürich</small>
            </div>
            <button
              className={s.link}
              onClick={() => {
                remember("activity", filters);
                go("users");
              }}
            >
              Verlauf öffnen <ChevronRight size={15} />
            </button>
          </div>
          <div className={u.root} data-compact-usage>
            {live?.series && live.coverage ? (
              <UsageChart
                key={period + year}
                metric={metric}
                setMetric={setMetric}
                data={live}
                drill={setDrill}
              />
            ) : (
              usage.pending ? <Pending label="Nutzung laden"/> : <p>Keine Messung verfügbar</p>
            )}
          </div>
        </section>
      </div>
      <div className={s.dashboard}>
        <section className={s.surface}>
          <div className={s.bar}>
            <h2>Fragenqualität</h2>
            <button className={s.link} onClick={() => open("open")}>
              Prüfbedarf · {fmt(quality)}
            </button>
          </div>
          {filteredYears.map((y) => (
            <button className={s.year} key={y.year} onClick={() => open("open", "", y.year)}>
              <strong>{y.year}</strong>
              <span className={s.track}>
                <i style={{ width: (y.open / y.total) * 100 + "%" }} />
              </span>
              <span>
                {fmt(y.open)} / {fmt(y.total)} offen
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          <div className={s.bar}>
            <button className={s.link} onClick={() => open("checked")}>
              Geprüft mit Hinweis · {fmt(d?.checked)}
            </button>
            <button className={s.link} onClick={() => open("backlog")}>
              Nachpflege · {fmt(d?.backlog)}
            </button>
          </div>
        </section>
        <section className={s.surface}>
          <h2>Zuletzt bearbeitet</h2>
          {data?.recent.slice(0, 3).map((h, i) => (
            <button
              className={s.year}
              key={i}
              onClick={() => go("quality", { id: h.id, view: "all" }, identity(h.id, h.q))}
            >
              <Clock3 size={16} />
              <span>
                {h.title} · {labels[h.action] || h.action}
              </span>
              <small>{stamp(h.at)}</small>
              <ChevronRight size={16} />
            </button>
          ))}
          {data && !data.recent.length && <p>Keine Änderungen protokolliert.</p>}
          <h3>Geplante Veröffentlichungen</h3>
          {data?.scheduled.map((p) => (
            <button
              key={p.id}
              className={s.link}
              onClick={() => go("quality", { id: p.id, view: "all" }, "", "Freigabe")}
            >
              {p.title} · {stamp(p.start)}–{stamp(p.end)}
            </button>
          ))}
          {data && !data.scheduled.length && <p className={s.subtle}>Keine Veröffentlichung geplant.</p>}
        </section>
      </div>
      <div className={s.bar}>
        <h2>Betrieb und Zugänge</h2>
        <button className={s.link} onClick={() => onNavigate("settings")}>
          Wartung {maintenance == null ? "–" : maintenance ? "aktiv" : "aus"} · System{" "}
          <ChevronRight size={15} />
        </button>
      </div>
      <div className={s.line}>
        <button onClick={() => go("users/manage")}>{fmt(stats?.accounts)} Konten</button> ·{" "}
        {fmt(stats?.activeWeek)} Anmeldungen oder Sync in 7 Tagen · {fmt(stats?.newWeek)} neue Konten ·{" "}
        {fmt(stats?.unconfirmed)} unbestätigte E-Mails · {fmt(data?.sets.length)} Sets · {fmt(data?.total)}{" "}
        Fragen
      </div>
      <ChristmasStats revision={revision} refresh={update} />
      {drill && (
        <div className={u.root}>
          <DetailSheet
            filters={filters}
            detail={drill}
            dismiss={() => setDrill(undefined)}
            onPerson={(person) => {
              remember("person", person.id);
              remember("activity", filters);
              go("users/manage");
            }}
          />
        </div>
      )}
    </div>
  );
}
function Metric({ label, value, note }: { label: string; value?: number; note?: string }) {
  return (
    <div className={styles.metric}>
      <dt>{label}</dt>
      <dd>{formatCount(value)}</dd>
      {note && <small>{note}</small>}
    </div>
  );
}

function formatCount(value: number | undefined) {
  return value === undefined ? "–" : number.format(value);
}

export function ChristmasStats({
  revision,
  refresh,
  archive = false,
}: {
  revision: number;
  refresh: () => void;
  archive?: boolean;
}) {
  const [data, setData] = useState<{
    sold: number;
    reserved: number;
    remaining: number;
    gross: number;
    refunds: number;
    test: boolean;
    status: string;
  }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const session = await ensureSession();
      if (!session) return;
      const response = await fetch("/api/admin/christmas", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (response.status === 404) return;
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (active) {
        setData(result);
        setError(false);
      }
    }
    void load().catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
    };
  }, [revision]);
  if (!data && !error && archive)
    return (
      <section className={styles.surface}>
        <h2>Weihnachtsvorverkauf · FS 2027</h2>
        <p>Keine Abrechnungsdaten verfügbar. Bestellungen und Zugangsrechte im jeweiligen Konto prüfen.</p>
        <button className={s.link} onClick={() => go("users/manage")}>
          Konten öffnen
        </button>
      </section>
    );
  if ((!data && !error) || (!archive && !inSale(Date.now()) && !data?.reserved)) return null;
  return (
    <section className={styles.surface} aria-labelledby="christmas-stats">
      <div className={styles.sectionHeading}>
        <div>
          <h2 id="christmas-stats">Weihnachtsvorverkauf · FS 2027{data?.test ? " · Test" : ""}</h2>
          {data && !error && <p role="status">{data.status}</p>}
          <p>{SALE_CAPACITY} Plätze insgesamt. Erstattete Verkäufe bleiben mitgezählt.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={refresh}>
          Aktualisieren
        </button>
      </div>
      {error ? (
        <p role="alert">Kennzahlen derzeit nicht verfügbar.</p>
      ) : (
        data && (
          <dl className={styles.metrics}>
            <Metric label="Verkäufe" value={data.sold} />
            <Metric label="Offene Reservierungen" value={data.reserved} />
            <Metric label="Verbleibende Plätze" value={data.remaining} />
            <Metric
              label="Bruttoumsatz (CHF)"
              value={data.gross / 100}
              note={`Erstattet CHF ${(data.refunds / 100).toFixed(2)}`}
            />
          </dl>
        )
      )}
    </section>
  );
}
