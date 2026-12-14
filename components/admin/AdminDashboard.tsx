"use client";

import { useEffect, useState } from "react";
import { AtlasIcon, type AtlasIconName } from "../AtlasIcon";
import { readAdminOverview, type AdminOverview } from "@/lib/adminInsights";
import type { AdminView } from "./AdminWorkspace";
import styles from "./AdminConsole.module.css";

type Catalog = { exercises: number; pastExams: number; questions: number };

const shortcuts: Array<{ view: AdminView; label: string; icon: AtlasIconName }> = [
  { view: "assessments", label: "Übungen bearbeiten", icon: "book" },
  { view: "altfragen", label: "Altfragen bearbeiten", icon: "archive" },
  { view: "downloads", label: "Unterlagen verwalten", icon: "folder" },
  { view: "settings", label: "Systemeinstellungen", icon: "settings" }
];

const number = new Intl.NumberFormat("de-CH");

export function AdminDashboard({ onNavigate }: { onNavigate: (view: AdminView) => void }) {
  const [stats, setStats] = useState<AdminOverview | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [statsError, setStatsError] = useState("");
  const [catalogError, setCatalogError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    readAdminOverview(controller.signal).then((result) => {
      if (!controller.signal.aborted) setStats(result);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setStatsError(error instanceof Error ? error.message : "Kennzahlen konnten nicht geladen werden.");
    });
    fetch("/api/assessments/counts", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Katalogzahlen sind nicht verfügbar.");
      const counts = await response.json() as Catalog;
      if (!controller.signal.aborted) setCatalog(counts);
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogError(true);
    });
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setStatsError("");
    setCatalogError(false);
    setRevision((value) => value + 1);
  }

  return (
    <div className={styles.dashboard}>
      <section className={styles.surface} aria-labelledby="overview-people">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="overview-people">Nutzer:innen</h2>
            <p>Registrierungen und Aktivität im laufenden Betrieb</p>
          </div>
          <button className="btn-secondary" onClick={() => onNavigate("users")} type="button">Konten öffnen <AtlasIcon name="chevronRight" size={15} /></button>
        </div>
        <dl className={styles.metrics}>
          <Metric label="Registrierte Konten" value={stats?.accounts} />
          <Metric label="Aktiv in 7 Tagen" value={stats?.activeWeek} note="Anmeldung oder Lernfortschritt synchronisiert" />
          <Metric label="Neu in 7 Tagen" value={stats?.newWeek} />
          <Metric label="E-Mail offen" value={stats?.unconfirmed} />
        </dl>
        {statsError && (
          <div className={styles.inlineNotice} role="alert">
            <span>{statsError}</span>
            <button type="button" className="btn-secondary" onClick={refresh}>Erneut laden</button>
          </div>
        )}
      </section>

      <div className={styles.dashboardColumns}>
        <section className={styles.surface} aria-labelledby="overview-work">
          <div className={styles.sectionHeading}><h2 id="overview-work">Offene Aufgaben</h2></div>
          <div className={styles.actionList}>
            <button onClick={() => onNavigate("requests")} type="button">
              <AtlasIcon name="archive" size={18} />
              <span>Altfragen-Freigaben</span>
              <strong>{formatCount(stats?.pendingRequests)}</strong>
              <AtlasIcon name="chevronRight" size={16} />
            </button>
            <button onClick={() => onNavigate("reviews")} type="button">
              <AtlasIcon name="checklist" size={18} />
              <span>Kommentare moderieren</span>
              <strong>{formatCount(stats?.pendingReviews)}</strong>
              <AtlasIcon name="chevronRight" size={16} />
            </button>
          </div>
        </section>

        <section className={styles.surface} aria-labelledby="overview-catalog">
          <div className={styles.sectionHeading}><h2 id="overview-catalog">Inhalte</h2></div>
          <dl className={styles.catalogMetrics}>
            <Metric label="Übungen" value={catalog?.exercises} />
            <Metric label="Altfragen-Sets" value={catalog?.pastExams} />
            <Metric label="Fragen" value={catalog?.questions} />
          </dl>
          {catalogError && <div className={styles.inlineNotice} role="alert"><span>Der Katalog konnte gerade nicht geladen werden.</span><button className="btn-secondary" onClick={refresh} type="button">Erneut laden</button></div>}
        </section>
      </div>

      <section className={styles.surface} aria-labelledby="overview-shortcuts">
        <div className={styles.sectionHeading}><h2 id="overview-shortcuts">Direktzugriff</h2></div>
        <div className={styles.shortcuts}>
          {shortcuts.map(({ view, label, icon }) => (
            <button key={view} onClick={() => onNavigate(view)} type="button">
              <AtlasIcon name={icon} size={18} /><span>{label}</span><AtlasIcon name="chevronRight" size={15} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, note }: { label: string; value?: number; note?: string }) {
  return <div className={styles.metric}><dt>{label}</dt><dd>{formatCount(value)}</dd>{note && <small>{note}</small>}</div>;
}

function formatCount(value: number | undefined) {
  return value === undefined ? "–" : number.format(value);
}
