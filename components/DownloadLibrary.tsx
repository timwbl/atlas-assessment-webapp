"use client";

import { useEffect, useMemo, useState } from "react";
import type { AtlasIconName } from "./AtlasIcon";
import { DownloadCard } from "./DownloadCard";
import { DownloadSections } from "./DownloadSections";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { useUserStudyContext } from "./study/UserStudyProvider";
import {
  downloadBlocksForSemester,
  DOWNLOAD_SEMESTERS,
  loadSummaryDownloads,
  semesterTitle,
  SUMMARY_DOWNLOADS_CHANGED_EVENT,
  type SemesterId,
  type SummaryDownload
} from "@/lib/summaryDownloads";
import {
  examLabel,
  legacySemesterId,
  normalizedBlockId,
  selectedBlockIds,
  semesterConfig,
  studyProfileForLegacyId,
  studySemesterForLegacyId,
  type ExamId
} from "@/lib/studyProgram";

export function DownloadLibrary() {
  const { hydrated, contentSettings: settings } = useUserStudyContext();
  const [downloads, setDownloads] = useState<SummaryDownload[]>([]);
  const [query, setQuery] = useState("");
  const [semester, setSemester] = useState<SemesterId | "">("");
  const [blockId, setBlockId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void refresh();

    function onChange() {
      void refresh();
    }

    window.addEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!hydrated || !settings.studyYear || !settings.semester) return;
    const preferredSemester = legacySemesterId(settings.semester, settings.studyYear);
    if (!preferredSemester) return;
    setSemester(preferredSemester);
    setBlockId((current) => current.startsWith(`${preferredSemester}-`) ? current : "");
  }, [hydrated, settings.semester, settings.studyYear]);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setDownloads(await loadSummaryDownloads());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Zusammenfassungen konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }

  const studySemester = studySemesterForLegacyId(semester);
  const studyProfile = studyProfileForLegacyId(semester);
  const examConfig = semesterConfig(studySemester, studyProfile?.studyYear || settings.studyYear);
  const [localExam, setLocalExam] = useState<ExamId | null>(null);
  const selectedExam = localExam;
  const profileSemesterId = settings.studyYear && settings.semester
    ? legacySemesterId(settings.semester, settings.studyYear)
    : null;
  const localExamBlockIds = useMemo(
    () => selectedExam && examConfig
      ? new Set(examConfig.exams[selectedExam]?.blocks || [])
      : null,
    [examConfig, selectedExam]
  );
  const blockOptions = useMemo(() => {
    const profileBlockIds = selectedBlockIds(settings);
    return semester
      ? downloadBlocksForSemester(semester).filter((block) => {
        const profileBlockId = block.canonicalBlockId || normalizedBlockId(block.title);
        if (localExamBlockIds && profileBlockId) return localExamBlockIds.has(profileBlockId);
        if (!settings.studyYear || !settings.semester || semester !== profileSemesterId) return true;
        return !!profileBlockId && profileBlockIds.includes(profileBlockId);
      })
      : [];
  }, [localExamBlockIds, profileSemesterId, semester, settings]);
  const filtered = useMemo(() => {
    if (!semester) return [];

    const needle = query.trim().toLowerCase();
    const allowedBlockIds = new Set(blockOptions.map((block) => block.id));
    return downloads.filter((item) => {
      const haystack = [
        item.title,
        item.semester,
        item.blockTitle,
        item.description,
        item.version,
        item.fileName
      ].join(" ").toLowerCase();

      return item.semester === semester
        && allowedBlockIds.has(item.blockId)
        && (!needle || haystack.includes(needle))
        && (!blockId || item.blockId === blockId);
    });
  }, [blockId, blockOptions, downloads, query, semester]);

  useEffect(() => {
    if (blockId && !blockOptions.some((block) => block.id === blockId)) setBlockId("");
  }, [blockId, blockOptions]);

  function setExamFilter(exam: ExamId | null) {
    setLocalExam(exam);
    setBlockId("");
  }

  useEffect(() => {
    setLocalExam(null);
  }, [semester]);

  return (
    <main id="top" className="shell library-shell summary-library-shell">
      <header className="summary-page-head">
        <div>
          <h1>Zusammenfassungen</h1>
          <p>Lernunterlagen nach Fachsemester, Prüfung und Block.</p>
        </div>
      </header>

      <DownloadSections active="summaries" />
      <section className="summary-control-card" aria-label="Zusammenfassungen filtern">
        <div className="summary-control-head">
          <div>
            <strong>Auswahl</strong>
            <span>{semester ? semesterTitle(semester) : "Noch kein Fachsemester gewählt"}</span>
          </div>
          {examConfig && (
            <div className="study-filter-chips study-filter-chips--library" aria-label="Prüfungsfilter">
              <button className={!selectedExam ? "is-active" : ""} onClick={() => setExamFilter(null)} type="button">
                Alle
              </button>
              {examConfig.defaultExamGroup.map((exam) => (
                <button
                  className={selectedExam === exam ? "is-active" : ""}
                  key={exam}
                  onClick={() => setExamFilter(exam)}
                  type="button"
                >
                  {examLabel(exam)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="summary-control-grid">
          <label className="summary-control-field">
            <span>Fachsemester</span>
            <AtlasDropdown
              ariaLabel="Fachsemester auswählen"
              value={semester}
              onChange={(nextSemester) => {
                setSemester(nextSemester);
                setBlockId("");
              }}
              options={[
                { value: "", label: "Bitte auswählen" },
                ...DOWNLOAD_SEMESTERS.map((item) => ({ value: item.id, label: item.title }))
              ]}
            />
          </label>
          <label className="summary-control-field summary-control-field--wide">
            <span>Suche</span>
            <input
              className="input"
              type="search"
              name="atlas-summary-download-search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Zusammenfassung suchen"
            />
          </label>
          <label className="summary-control-field">
            <span>Block</span>
            <AtlasDropdown
              ariaLabel="Block auswählen"
              value={blockId}
              disabled={!semester}
              onChange={setBlockId}
              options={[
                { value: "", label: "Alle Blöcke" },
                ...blockOptions.map((block) => ({ value: block.id, label: block.title }))
              ]}
            />
          </label>
        </div>
      </section>

      {error && <div className="card mt-5 border-red-300 p-4 text-red-600" role="alert">{error}</div>}
      {loading && <div className="card library-empty-card mt-5 p-5 text-[var(--muted)]" role="status">Zusammenfassungen werden geladen…</div>}

      {!loading && !error && downloads.length === 0 && (
        <p className="card library-empty-card summary-empty-card mt-5 p-5">Es sind noch keine Zusammenfassungen verfügbar.</p>
      )}

      {!loading && downloads.length > 0 && !semester && (
        <p className="card library-empty-card summary-empty-card mt-5 p-5">Bitte wähle ein Fachsemester.</p>
      )}

      {!loading && downloads.length > 0 && semester && (
        <section className="library-results-section mt-6" aria-labelledby="summary-results-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-3xl font-black" id="summary-results-heading">{semesterTitle(semester)}</h2>
            <span className="pill">{filtered.length} {filtered.length === 1 ? "Datei" : "Dateien"}</span>
          </div>
          {filtered.length > 0 ? (
            <div className="catalog-card-grid">
              {blockOptions.flatMap((block) => filtered
                .filter((item) => item.blockId === block.id)
                .sort((a, b) => b.uploadDate.localeCompare(a.uploadDate))
                .map((item) => (
                  <DownloadCard
                    block={block}
                    file={item}
                    icon={summaryBlockIcon(block.title, block.subtitle)}
                    key={item.id}
                    showCopyright
                  />
                )))}
            </div>
          ) : (
            <p className="card library-empty-card summary-empty-card p-5">Keine passenden Zusammenfassungen.</p>
          )}
        </section>
      )}
    </main>
  );
}

function summaryBlockIcon(title: string, subtitle?: string): AtlasIconName {
  const normalized = normalizeText(`${title} ${subtitle || ""}`);
  const number = title.match(/\d+/)?.[0] || "";
  if (normalized.includes("herz") || normalized.includes("atmung") || normalized.includes("gasaustausch")) return "cardio";
  if (normalized.includes("verdauung") || normalized.includes("metabolismus")) return "metabolism";
  if (normalized.includes("niere") || normalized.includes("elektrolyt") || normalized.includes("saure")) return "kidney";
  if (normalized.includes("blut") || normalized.includes("abwehr") || normalized.includes("immun")) return "blood";
  if (normalized.includes("endokrinologie") || normalized.includes("endokrin") || normalized.includes("reproduktion")) return "endocrine";
  if (normalized.includes("zns") || normalized.includes("sinnesorgane") || normalized.includes("verhalten")) return "neuro";
  const fallback: Record<string, AtlasIconName> = {
    "1": "heart",
    "2": "cells",
    "3": "atom",
    "4": "pulse",
    "5": "ethics",
    "6": "planetary",
    "7": "psychosocial",
    "8": "movement",
    "9": "development"
  };
  return fallback[number] || "book";
}

function normalizeText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}
