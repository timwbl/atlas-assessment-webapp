"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { blockColor } from "@/lib/blockColors";
import {
  DOWNLOAD_SEMESTERS, SUMMARY_DOWNLOADS_CHANGED_EVENT, downloadBlocksForSemester,
  formatFileSize, formatUploadDate, getSummaryBlock, loadAnkiDownloads, triggerSummaryDownload, type SummaryDownload
} from "@/lib/summaryDownloads";
import { legacySemesterId, normalizedBlockId, selectedBlockIds } from "@/lib/studyProgram";
import { AtlasIcon } from "./AtlasIcon";
import { DownloadSections } from "./DownloadSections";
import { useUserStudyContext } from "./study/UserStudyProvider";

export function AnkiDownloads() {
  const { hydrated, contentSettings: settings } = useUserStudyContext();
  const [decks, setDecks] = useState<SummaryDownload[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let active = true;
    const reload = () => setAttempt((current) => current + 1);
    setLoadFailed(false);
    loadAnkiDownloads().then((items) => {
      if (active) setDecks(items);
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    window.addEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, reload);
    return () => {
      active = false;
      window.removeEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, reload);
    };
  }, [attempt]);

  const semesterId = legacySemesterId(settings.semester, settings.studyYear);
  const profileBlocks = new Set(selectedBlockIds(settings));
  const matches = (decks || []).filter((deck) => {
    const block = getSummaryBlock(deck.blockId);
    if (!block || deck.semester !== semesterId) return false;
    return profileBlocks.has(block.canonicalBlockId || normalizedBlockId(block.title) || "");
  });
  const showMatches = matches.length > 0 && !showAll;
  const visible = showMatches ? matches : decks || [];

  return (
    <main id="top" className="shell library-shell summary-library-shell">
      <header className="summary-page-head">
        <div>
          <h1>Anki-Stapel</h1>
          <p>Paket herunterladen und in Anki importieren.</p>
        </div>
      </header>
      <DownloadSections active="anki" />
      {hydrated && decks && !loadFailed && matches.length > 0 && (
        <div className="study-filter-chips mb-5" role="group" aria-label="Stapelauswahl">
          <button type="button" aria-pressed={showMatches} className={showMatches ? "is-active" : ""} onClick={() => setShowAll(false)}>Für dein Studienprofil</button>
          <button type="button" aria-pressed={!showMatches} className={showMatches ? "" : "is-active"} onClick={() => setShowAll(true)}>Alle Stapel</button>
        </div>
      )}
      {hydrated && !!decks?.length && !loadFailed && semesterId && !matches.length && (
        <p className="mb-4 text-sm text-[var(--muted)]">Für dein Studienprofil gibt es noch keinen Stapel. Hier siehst du alle verfügbaren Stapel.</p>
      )}
      {loadFailed ? (
        <div className="card p-5" role="alert">
          <p>Die Stapel konnten nicht geladen werden.</p>
          <button className="btn-secondary mt-3" onClick={() => setAttempt((current) => current + 1)} type="button">Erneut laden</button>
        </div>
      ) : !decks || !hydrated ? (
        <p className="card p-5" role="status">Stapel werden geladen …</p>
      ) : decks.length === 0 ? (
        <p className="card p-5">Es wurden noch keine Anki-Stapel veröffentlicht.</p>
      ) : DOWNLOAD_SEMESTERS.map((semester) => {
        const items = visible.filter((deck) => deck.semester === semester.id);
        if (!items.length) return null;
        return (
          <section key={semester.id} aria-labelledby={semester.id} className="mb-8">
            <div className="mb-3">
              <p className="eyebrow">{semester.id}</p>
              <h2 className="text-2xl font-black" id={semester.id}>{semester.title}</h2>
            </div>
            <div className="summary-download-grid">
              {downloadBlocksForSemester(semester.id).map((block) => {
                const blockDecks = items.filter((deck) => deck.blockId === block.id);
                if (!blockDecks.length) return null;
                return (
                  <section className="summary-block-card" key={block.id} style={{ "--download-accent": blockColor(block.canonicalBlockId || block.title) } as CSSProperties}>
                    <div className="summary-block-card-head">
                      <span className="summary-block-icon" aria-hidden="true"><AtlasIcon name="layers" /></span>
                      <div className="min-w-0">
                        <h3>{block.title}</h3>
                        {block.subtitle && <p>{block.subtitle}</p>}
                      </div>
                    </div>
                    <div className="summary-file-list">
                      {blockDecks.map((deck) => <DeckFile deck={deck} key={deck.id} />)}
                    </div>
                  </section>
                );
              })}
            </div>
          </section>
        );
      })}
    </main>
  );
}

function DeckFile({ deck }: { deck: SummaryDownload }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function download() {
    setError("");
    setProgress(0);
    try {
      await triggerSummaryDownload(deck, (fraction) => setProgress(Math.round(fraction * 100)));
    } catch {
      setError("Der Stapel konnte nicht vollständig geladen werden. Bitte versuche es erneut.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <article className="anki-file">
      <h4 className="font-bold">{deck.title}</h4>
      {deck.description && <p className="summary-file-description">{deck.description}</p>}
      <p className="anki-file-meta">
        {[deck.version, "APKG", formatFileSize(deck.fileSize), formatUploadDate(deck.uploadDate)].filter(Boolean).join(" · ")}
      </p>
      <button className="summary-file-button" type="button" disabled={progress !== null} onClick={download}
        aria-label={`${deck.blockTitle}, ${deck.title} herunterladen`}>
        <AtlasIcon name="download" />
        <span>{progress === null ? "Stapel herunterladen" : `Lädt … ${progress} %`}</span>
      </button>
      {error && <p className="mt-2 text-sm" role="alert">{error}</p>}
    </article>
  );
}
