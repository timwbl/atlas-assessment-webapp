"use client";

import { currentQuestionStats } from "@/lib/currentQuestionStats";
import Link from "next/link";
import { EkpCatalogCard } from "./EkpCatalog";
import { TrainingChoices } from "./TrainingChoices";
import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { AltfragenAccessPanel } from "./AltfragenAccessPanel";
import { AtlasIcon, type AtlasIconName } from "./AtlasIcon";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { CatalogCardHeader } from "./ui/CatalogCardHeader";
import {
  ALTFRAGEN_ACCESS_CHANGED_EVENT,
  canAccessAltfragen
} from "@/lib/altfragenAccess";
import { loadAssessmentSummaries, loadProtectedAltfragenSummaries } from "@/lib/assessmentClient";
import {
  examPoolId, ROUND_SIZE,
  altfragenExams, blockMatchesExam, catalogMatchesExam, altfragenBlockAccent, altfragenCatalogBlockLabel, altfragenCatalogBlocks, altfragenCatalogExam, type AltfragenExamId
} from "@/lib/altfragenCatalog";
import { getAllProgress, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
import {
  altfragenDocumentBlocks,
  DOWNLOAD_SEMESTERS,
  formatFileSize,
  formatUploadDate,
  loadAltfragenDocuments,
  semesterTitle,
  SUMMARY_DOWNLOADS_CHANGED_EVENT,
  triggerSummaryDownload,
  type AltfragenDocument
} from "@/lib/summaryDownloads";
import {
  blockIdForContent,
  STUDY_YEARS,
  examLabel,
  isAltfragenValue,
  isThreeDContent,
  type StudyYear
} from "@/lib/studyProgram";
import { AUTH_SESSION_CHANGED_EVENT } from "@/lib/supabaseClient";
import { ekpCatalog, isEkpSelfTest } from "@/lib/ekpAltfragen";
import { mc1Catalog } from "@/lib/mc1Altfragen";
import type {
  AssessmentProgress,
  AssessmentSummary,
  LoadedAssessmentSummary
} from "@/lib/types";

export function AltfragenLibrary() {
  const [year, setYear] = useState<StudyYear | null>(null);
  const [loaded, setLoaded] = useState<LoadedAssessmentSummary[]>([]);
  const [protectedCatalogs, setProtectedCatalogs] = useState<LoadedAssessmentSummary[]>([]);
  const [documents, setDocuments] = useState<AltfragenDocument[]>([]);
  const [progress, setProgress] = useState<Record<string, AssessmentProgress>>({});
  const [access, setAccess] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [scope, setScope] = useState<AltfragenExamId | null>(null);
  const [blockId, setBlockId] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialYear = STUDY_YEARS.find(({ id }) => id === params.get("year"))?.id;
    if (initialYear) {
      setYear(initialYear);
      setScope(altfragenExams(initialYear).find((exam) => exam === params.get("exam")) || null);
    }
  }, []);

  const family = year === "year1" ? "year1" : year === "year2" ? "mc1" : year === "year4" ? "ekp" : null;
  const [loadedFamily, setLoadedFamily] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setLoadedFamily("");
    setCatalogError("");
    setProtectedCatalogs([]);
    if (!access || !family) return;
    let active = true;
    // A missing catalogue in another year must never hide this year's questions.
    void loadProtectedAltfragenSummaries(family)
      .then(items => {
        if (!active) return;
        if (!items.some(item => item.assessment))
          throw new Error("Die Altfragen konnten nicht abgerufen werden. Bitte prüfe deine Anmeldung.");
        setProtectedCatalogs(items);
        setLoadedFamily(family);
      })
      .catch((cause: unknown) => {
        if (active) setCatalogError(cause instanceof Error ? cause.message : "Die geschützten Kataloge konnten nicht geladen werden.");
      });
    return () => { active = false; };
  }, [access, family, retry]);

  useEffect(() => {
    void loadAssessmentSummaries()
      .then(setLoaded)
      .catch((loadError: unknown) => setError(
        loadError instanceof Error ? loadError.message : "Altfragen konnten nicht geladen werden."
      ));
    setProgress(getAllProgress());

    function updateProgress() {
      setProgress(getAllProgress());
    }

    window.addEventListener(PROGRESS_CHANGED_EVENT, updateProgress);
    return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, updateProgress);
  }, []);

  useEffect(() => {
    if (!access) {
      setDocuments([]);
      setDocumentsLoading(false);
      return;
    }

    async function refreshDocuments() {
      setDocumentsLoading(true);
      try {
        setDocuments(await loadAltfragenDocuments());
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Altfragen-Dokumente konnten nicht geladen werden.");
      } finally {
        setDocumentsLoading(false);
      }
    }

    void refreshDocuments();
    window.addEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, refreshDocuments);
    return () => window.removeEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, refreshDocuments);
  }, [access]);

  useEffect(() => {
    async function refreshAccess() {
      setCheckingAccess(true);
      setAccess(await canAccessAltfragen().catch(() => false));
      setCheckingAccess(false);
    }

    void refreshAccess();
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, refreshAccess);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refreshAccess);
    window.addEventListener("storage", refreshAccess);
    return () => {
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, refreshAccess);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refreshAccess);
      window.removeEventListener("storage", refreshAccess);
    };
  }, []);

  const assessments = useMemo(
    () => [...loaded, ...protectedCatalogs]
      .map((item) => item.assessment)
      .filter((assessment): assessment is AssessmentSummary => (
        !!assessment
        && assessment.active !== false
        && !isEkpSelfTest(assessment.id) && isAltfragenValue(assessment.block)
        && !isThreeDContent(assessment)
      )),
    [loaded, protectedCatalogs]
  );

  const exams = year ? altfragenExams(year) : [];
  const blockOptions = useMemo(() => {
    if (!year || !scope || scope === "EKP") return [];
    return [...new Set([...assessments.flatMap(altfragenCatalogBlocks), ...documents.flatMap(documentBlockIds)])]
      .filter((id) => blockMatchesExam(id, year, scope)).sort(compareBlockIds);
  }, [assessments, documents, scope, year]);

  const examCatalogs = useMemo(() => year && scope
    ? assessments.filter((item) => catalogMatchesExam(item, year, scope)) : [], [assessments, year, scope]);
  const roundId = year && scope && scope !== "EKP"
    && examCatalogs.reduce((count, item) => count + item.questionCount, 0) >= ROUND_SIZE
    ? examCatalogs.length === 1 ? examCatalogs[0].id : examPoolId(year, scope)
    : null;

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("de-CH");
    if (!year || !scope) return [];
    return examCatalogs.filter((assessment) => (!blockId || altfragenCatalogBlocks(assessment).includes(blockId))
      && [assessment.title, assessment.lectureCode, assessment.sourceSummary, ...assessment.tags]
        .join(" ").toLocaleLowerCase("de-CH").includes(needle));
  }, [examCatalogs, blockId, query, scope, year]);

  const filteredDocuments = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("de-CH");
    if (!year || !scope || scope === "EKP") return [];
    return documents.filter((document) => documentBlockIds(document).some((id) =>
      blockMatchesExam(id, year, scope) && (!blockId || id === blockId))
      && [document.title, document.description, document.fileName, document.blockTitle, semesterTitle(document.semester)]
        .join(" ").toLocaleLowerCase("de-CH").includes(needle));
  }, [blockId, documents, query, scope, year]);

  function selectExam(exam: AltfragenExamId | null) {
    setScope(exam);
    setBlockId("");
    setQuery("");
  }

  async function downloadDocument(document: AltfragenDocument) {
    setDownloadingId(document.id);
    setError("");
    try {
      await triggerSummaryDownload(document);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Download nicht verfügbar.");
    } finally {
      setDownloadingId("");
    }
  }

  return (
    <main className="shell atlas-subpage-shell altfragen-library-shell" id="top">
      <header className="glass library-hero atlas-subpage-hero altfragen-page-head rounded-[28px] p-6 md:p-8">
        <h1 className="library-title mt-2 max-w-3xl text-4xl font-black leading-[1.02] md:text-6xl">
          Altfragen
        </h1>
        <p className="mt-3 max-w-2xl text-[var(--muted)]">
          Prüfungsfragen nach Studienjahr, Prüfung und Block.
        </p>
      </header>
      <nav className="mobile-library-tabs mobile-only" aria-label="Fragenbereiche">
        <Link href="/assessments">Übungen</Link>
        <Link aria-current="page" className="is-active" href="/altfragen">Altfragen</Link>
      </nav>

      {checkingAccess ? (
        <section className="card mt-5 p-5 text-[var(--muted)]" role="status">Zugriff wird geprüft …</section>
      ) : !access ? (
        <div className="mt-5">
          <AltfragenAccessPanel onUnlocked={() => setAccess(true)} />
        </div>
      ) : (
        <>
          <section className="card mt-5 grid grid-cols-1 gap-5 p-4 md:gap-6 md:p-5">
            <div className="flex min-w-0 flex-col items-start gap-2 md:gap-2.5">
              <div className="eyebrow" id="altfragen-year">Studienjahr</div>
              <div className="study-filter-chips altfragen-scope-tabs max-sm:!flex-wrap max-sm:[&>button]:!flex-[1_0_45%]" role="group" aria-labelledby="altfragen-year">
                {STUDY_YEARS.map(({ id, label }) => (
                  <button key={id} type="button" className={year === id ? "is-active" : ""}
                    aria-pressed={year === id} onClick={() => { if (year !== id) { setYear(id); selectExam(null); } }}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {year && (exams.length ? (
              <div className="flex min-w-0 flex-col items-start gap-2 md:gap-2.5">
                <div className="eyebrow" id="altfragen-exam">Prüfung</div>
                <div className="study-filter-chips altfragen-scope-tabs" role="group" aria-labelledby="altfragen-exam">
                  {exams.map((exam) => (
                    <button className={scope === exam ? "is-active" : ""} aria-pressed={scope === exam}
                      key={exam} onClick={() => selectExam(exam)} type="button">
                      {examLabel(exam)}
                    </button>
                  ))}
                </div>
              </div>
            ) : <p className="text-[var(--muted)]">Inhalte folgen.</p>)}
            <p className="max-w-[85ch] text-[0.8125rem] leading-relaxed text-[var(--muted)]">
              Altfragen wurden mithilfe von Algorithmen aus studentischen Gedächtnisprotokollen und Probeprüfungen zusammengestellt. ATLAS kann ihre fachliche Richtigkeit nicht garantieren.
            </p>
            {scope && <div className={`assessment-filters grid gap-3 ${blockOptions.length ? "md:grid-cols-[1.4fr_1fr]" : ""}`}>
              <input
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                className="input"
                inputMode="search"
                name="atlas-altfragen-search"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Altfragen suchen"
                spellCheck={false}
                type="search"
                value={query}
              />
              {blockOptions.length > 0 && <AtlasDropdown
                ariaLabel="Block filtern"
                value={blockId}
                onChange={setBlockId}
                options={[
                  { value: "", label: "Alle Blöcke" },
                  ...blockOptions.map((value) => ({
                    value,
                    label: formatBlockOptionLabel(value, blockOptions)
                  }))
                ]}
              />}
            </div>}
          </section>

          {error && <div className="card mt-5 border-red-300 p-4 text-red-600">{error}</div>}

          {year && scope && loadedFamily !== family && (
            <div className="card mt-6 p-5" role="status">
              {catalogError ? <><p>{catalogError}</p>
                <button type="button" className="btn-secondary mt-3" onClick={() => setRetry(r=>r+1)}>Erneut laden</button>
              </> : <p>Altfragen werden geladen …</p>}
            </div>
          )}
          {year && scope && loadedFamily === family && <section className="mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow">{STUDY_YEARS.find(({ id }) => id === year)?.label}</p>
                <h2 className="text-3xl font-black">{examLabel(scope)}</h2>
              </div>
              <span className="pill">{filtered.length} {scope === "EKP"
                ? filtered.length === 1 ? "Katalog" : "Kataloge"
                : filtered.length === 1 ? "Übung" : "Übungen"}</span>
            </div>
            {roundId && (
              <div className="mb-4">
                <TrainingChoices key={roundId} id={roundId} progress={progress} sources={examCatalogs}
                  title={`Gesamte Prüfung · ${examLabel(scope)}`} altfragen />
              </div>
            )}
            {filtered.length ? (
              <div className={scope === "EKP" ? "ekp-catalog-grid" : "catalog-card-grid"}>
                {filtered.map((assessment) => (
                  <AltfragenAssessmentCard
                    assessment={assessment}
                    key={assessment.id}
                    progress={progress[assessment.id]}
                  />
                ))}
              </div>
            ) : (
              <div className="card p-8 text-center">
                <h3 className="text-2xl font-black">Keine passenden Altfragen</h3>
                <p className="mt-2 text-[var(--muted)]">
                  Für diese Auswahl sind aktuell keine korrekt zugeordneten Altfragen vorhanden.
                </p>
              </div>
            )}
          </section>}

          {year && scope && scope !== "EKP" && <section className="altfragen-documents-section">
            <div className="altfragen-documents-head">
              <div>
                <p className="eyebrow">Dokumentbibliothek</p>
                <h2>Weitere Altfragen</h2>
                <p>
                  Originaldokumente und zusätzliche Altfragen, die noch nicht als interaktive Übung vorliegen.
                </p>
              </div>
              <span className="pill">{filteredDocuments.length} Dokumente</span>
            </div>

            {documentsLoading ? (
              <div className="card altfragen-documents-loading">Dokumente werden geladen…</div>
            ) : filteredDocuments.length === 0 ? (
              <div className="card altfragen-documents-empty">
                <h3>Noch keine passenden Dokumente</h3>
                <p>
                  Sobald zusätzliche Altfragen hochgeladen wurden, erscheinen sie hier nach Fachsemester und Block.
                </p>
              </div>
            ) : (
              <div className="altfragen-document-semesters">
                {DOWNLOAD_SEMESTERS.map((semester) => {
                  const semesterDocuments = filteredDocuments.filter((document) => document.semester === semester.id);
                  if (!semesterDocuments.length) return null;
                  return (
                    <section className="altfragen-document-semester" key={semester.id}>
                      <div className="altfragen-document-semester-head">
                        <div>
                          <div className="eyebrow">Fachsemester</div>
                          <h3>{semester.title}</h3>
                        </div>
                        <span className="pill">{semesterDocuments.length} Datei{semesterDocuments.length === 1 ? "" : "en"}</span>
                      </div>
                      <div className="altfragen-document-grid">
                        {semesterDocuments.map((document) => (
                          <article
                            className="altfragen-document-card"
                            key={document.id}
                            style={{ "--download-accent": altfragenBlockAccent(documentBlockIds(document)) } as CSSProperties}
                          >
                            <div className="altfragen-document-icon" aria-hidden="true">
                              <AtlasIcon name="fileText" size={22} />
                            </div>
                            <div className="altfragen-document-copy">
                              <div className="altfragen-document-tags">
                                <span className="download-accent-dot" />
                                {altfragenDocumentBlocks(document).map((block) => (
                                  <span className="pill" key={block.id}>{block.title}</span>
                                ))}
                                {document.version && <span className="pill">{document.version}</span>}
                              </div>
                              <h4>{document.title}</h4>
                              {document.description && (
                                <p>{document.description}</p>
                              )}
                              <small>
                                {fileTypeLabel(document)} · {formatFileSize(document.fileSize)} · {formatUploadDate(document.uploadDate)}
                              </small>
                            </div>
                            <button
                              className="altfragen-document-download"
                              disabled={downloadingId === document.id}
                              onClick={() => void downloadDocument(document)}
                              title={downloadingId === document.id ? "Download läuft" : "Herunterladen"}
                              type="button"
                            >
                              <AtlasIcon name="download" />
                              <span>{downloadingId === document.id ? "Lädt" : "Laden"}</span>
                            </button>
                          </article>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </section>}
        </>
      )}
    </main>
  );
}

function fileTypeLabel(document: AltfragenDocument): string {
  return document.fileName.split(".").pop()?.toUpperCase() || document.fileType || "Datei";
}

function documentBlockIds(document: AltfragenDocument): string[] {
  return altfragenDocumentBlocks(document)
    .map((block) => block.canonicalBlockId || blockIdForContent(block.title))
    .filter((id): id is string => !!id);
}

function AltfragenAssessmentCard({ assessment, progress }: { assessment: AssessmentSummary; progress?: AssessmentProgress }) {
  if (ekpCatalog(assessment.id)) return <EkpCatalogCard assessment={assessment} progress={progress}/>;
  const seen = currentQuestionStats(assessment.questionIds, progress).filter((stat) => stat.seen > 0).length;
  const percent = assessment.questionCount ? Math.round((seen / assessment.questionCount) * 100) : 0;
  const href = `/assessment/${assessment.id}?origin=altfragen`;
  const blocks = altfragenCatalogBlocks(assessment);
  const accent = altfragenBlockAccent(blocks);
  const mc1 = mc1Catalog(assessment.id);
  const blockLabel = altfragenCatalogBlockLabel(assessment);
  const exam = altfragenCatalogExam(assessment);
  const icon = mc1?.blocks.length === 3
    ? "archive"
    : blocks.length === 1 ? blockIcon(mc1 ? assessment.title : blocks[0]) : "archive";
  const title = cleanAltfragenTitle(assessment.title, blockLabel || "Altfragen");
  const j1Semester = blocks.length === 1 && /^block[1-9]$/.test(blocks[0])
    ? `${blockNumberFromId(blocks[0]) <= 4 ? 1 : 2}. Fachsemester`
    : null;

  return (
    <Link
      className="catalog-card"
      href={href}
      prefetch={false}
      style={{ "--catalog-accent": accent } as CSSProperties}
    >
      <CatalogCardHeader
        badge={`${percent}%`}
        description={mc1 ? "3. Fachsemester"
          : j1Semester || assessment.subject || "Prüfungsnahe Wiederholung"}
        icon={icon}
        label={blockLabel ? `Altfragen · ${blockLabel}` : "Altfragen"}
        title={title}
      />

      <div className="altfragen-practice-progress" aria-label={`${percent}% gesehen`}>
        <span style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>

      <div className="catalog-card-footer">
        <span>{assessment.questionCount} Fragen</span>
        {exam ? <span>{examLabel(exam)}</span> : null}
        <strong className="catalog-card-action">
          Öffnen <AtlasIcon name="arrowRight" size={14} />
        </strong>
      </div>
    </Link>
  );
}

function cleanAltfragenTitle(title: string, blockLabel: string): string {
  const cleaned = title
    .replace(/^Altfragen\s*/i, "")
    .replace(/^Block\s*(\d+)/i, "Block $1")
    .trim();
  return cleaned || blockLabel;
}

function blockIcon(title: string): AtlasIconName {
  const normalized = normalizeText(title);
  const number = title.match(/\d+/)?.[0] || "";
  if (normalized.includes("prufungssimulation") || normalized.includes("pruefungssimulation")) return "target";
  if (normalized.includes("herz") || normalized.includes("atmung") || normalized.includes("gasaustausch")) return "cardio";
  if (normalized.includes("verdauung") || normalized.includes("metabolismus")) return "metabolism";
  if (normalized.includes("niere") || normalized.includes("elektrolyt") || normalized.includes("saure")) return "kidney";
  if (normalized.includes("blut") || normalized.includes("abwehr") || normalized.includes("immun")) return "blood";
  if (normalized.includes("endokrinologie") || normalized.includes("endokrin") || normalized.includes("reproduktion")) return "endocrine";
  if (normalized.includes("zns") || normalized.includes("sinnesorgane") || normalized.includes("verhalten")) return "neuro";

  const icons: Record<string, AtlasIconName> = {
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

  return icons[number] || "archive";
}

function normalizeText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function compareBlockIds(a: string, b: string): number {
  const aYear = a.startsWith("j2-") ? 2 : 1;
  const bYear = b.startsWith("j2-") ? 2 : 1;
  if (aYear !== bYear) return aYear - bYear;
  return blockNumberFromId(a) - blockNumberFromId(b);
}

function formatBlockOptionLabel(value: string, options: readonly string[]): string {
  const number = blockNumberFromId(value);
  if (!number) return "Block";
  const duplicateNumber = options.some((id) => id !== value && blockNumberFromId(id) === number);
  const label = `Block ${number}`;
  return duplicateNumber ? `${value.startsWith("j2-") ? "J2" : "J1"} · ${label}` : label;
}

function blockNumberFromId(value: string): number {
  const match = value.match(/^j2-block(\d+)$/)
    || value.match(/^block(\d+)$/)
    || value.match(/(?:^|-)block-?(\d+)$/);
  return match ? Number(match[1]) : 0;
}
