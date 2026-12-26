"use client";

import { Pending } from "@/components/ui/Pending";
import { useEffect, useState } from "react";
import { readDownloadHistory, type DownloadHistory } from "@/lib/adminInsights";
import { AtlasIcon } from "../AtlasIcon";
import styles from "./AdminConsole.module.css";

const date = new Intl.DateTimeFormat("de-CH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich"
});

export function AdminDownloadHistory({ personId = null }: { personId?: string | null }) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ search: "", page: 0 });
  const [history, setHistory] = useState<DownloadHistory | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const heading = personId ? "person-downloads" : "all-downloads";
  const Heading = personId ? "h3" : "h2";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters(current => current.search === query.trim() ? current : { search: query.trim(), page: 0 });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const pending = new AbortController();
    setError("");
    setHistory(null);
    readDownloadHistory(personId, filters.search, filters.page, pending.signal).then(result => {
      if (pending.signal.aborted) return;
      const last = Math.max(0, Math.ceil(result.total / result.pageSize) - 1);
      if (filters.page > last) setFilters(current => ({ ...current, page: last }));
      else setHistory(result);
    }).catch((cause: unknown) => {
      if (!pending.signal.aborted) setError(cause instanceof Error ? cause.message : "Downloadverlauf nicht verfügbar.");
    });
    return () => pending.abort();
  }, [personId, filters, refresh]);

  return (
    <section className={personId ? styles.detailSection : styles.surface} aria-labelledby={heading}>
      <div className={styles.sectionHeading}>
        <div>
          <Heading id={heading}>Downloadverlauf</Heading>
          <p>Letzte 30 Tage{history && ` · ${history.total} ${history.total === 1 ? "Download" : "Downloads"}`}</p>
        </div>
        <button type="button" aria-label="Downloadverlauf aktualisieren" title="Aktualisieren"
          className={styles.downloadRefresh} onClick={() => setRefresh(r => r + 1)}>
          <AtlasIcon name="sync" size={17} />
        </button>
      </div>
      {!personId && <input type="search" value={query} autoComplete="off" maxLength={160}
        className="input" onChange={event => setQuery(event.target.value)}
        placeholder="Name, E-Mail, Titel oder Dateiname" aria-label="Downloads durchsuchen" />}
      {error ? <p role="alert" className={styles.detailStatus}>{error}</p> :
        !history ? <Pending shape="list" layout="table" label="Downloadverlauf laden"/> :
        !history.events.length ? <p role="status" className={styles.detailStatus}>
          {filters.search ? "Keine passenden Downloads." : "Noch keine Downloads im Verlauf."}
        </p> : <>
          <ol className={styles.downloadRows}>
            {history.events.map(item => (
              <li key={item.id} className={personId ? styles.personalDownload : undefined}>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.fileName}{item.version && ` · ${item.version}`}</small>
                </div>
                {!personId && <div>
                  <strong>{item.name || item.email || "Konto"}</strong>
                  {item.name && <small>{item.email}</small>}
                </div>}
                <time dateTime={item.at}>{date.format(new Date(item.at))}</time>
              </li>
            ))}
          </ol>
          {history.total > history.pageSize && <div className={styles.downloadPages}>
            <button type="button" className="btn-secondary" disabled={!filters.page}
              onClick={() => setFilters(f => ({ ...f, page: f.page - 1 }))}>Zurück</button>
            <span>{filters.page + 1} / {Math.ceil(history.total / history.pageSize)}</span>
            <button type="button" className="btn-secondary" disabled={(filters.page + 1) * history.pageSize >= history.total}
              onClick={() => setFilters(f => ({ ...f, page: f.page + 1 }))}>Weiter</button>
          </div>}
        </>}
      <p className={styles.detailStatus}>Erfasst wird die Übergabe der Datei an den Browser. Ob sie auf dem Gerät gespeichert wurde, bleibt unbekannt.</p>
    </section>
  );
}
