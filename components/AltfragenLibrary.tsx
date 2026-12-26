"use client";

import { Pending } from "@/components/ui/Pending";
import { currentQuestionStats } from "@/lib/currentQuestionStats";
import { learningTag } from "@/lib/lectureSearch";
import Link from "next/link";
import { EkpCatalogCard } from "./EkpCatalog";
import { TrainingChoices } from "./TrainingChoices";
import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { AltfragenAccessPanel } from "./AltfragenAccessPanel";
import { AtlasIcon } from "./AtlasIcon";
import { blockHref } from "@/lib/blockNavigation";
import { animateBlockGroup, BlockBrowser } from "./BlockBrowser";
import { examBlocks, registeredBlock, blockTitle } from "@/lib/blockRegistry";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import styles from "./BlockBrowser.module.css";
import {
  ALTFRAGEN_ACCESS_CHANGED_EVENT,
  canAccessAltfragen, type AltfragenAccessRequest
} from "@/lib/altfragenAccess";
import { loadProtectedAltfragenSummaries } from "@/lib/assessmentClient";
import {
  examPoolId, ROUND_SIZE,
  altfragenExams, blockMatchesExam, catalogMatchesExam, altfragenBlockAccent, altfragenCatalogBlocks, altfragenCatalogExam, type AltfragenExamId
} from "@/lib/altfragenCatalog";
import { getProgressSnapshot, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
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
import { PLAN_CHANGED_EVENT } from "@/lib/plusClient";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { readTab, type Term } from "@/lib/learningLocation";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { isEkpSelfTest } from "@/lib/ekpAltfragen";
import { semesterFour } from "@/lib/semesterFour";
import type {
  AssessmentProgress,
  AssessmentSummary,
  LoadedAssessmentSummary
} from "@/lib/types";

export function AltfragenLibrary() {
  const {settings,hydrated,profile}=useUserStudyContext();
  const [accessError,setAccessError]=useState(false);
  const [accessRetry,setAccessRetry]=useState(0);
  const [downloaded,setDownloaded]=useState("");
  const [documentsError,setDocumentsError]=useState(false);
  const [year, setYear] = useState<StudyYear | null>(null);
  const [checkedRequest,setCheckedRequest]=useState<AltfragenAccessRequest|null>();
  const [protectedCatalogs, setProtectedCatalogs] = useState<LoadedAssessmentSummary[]>([]);
  const [documents, setDocuments] = useState<AltfragenDocument[]>([]);
  const [progress, setProgress] = useState<Record<string, AssessmentProgress>>({});
  const [access, setAccess] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [scope, setScope] = useState<AltfragenExamId | null>(null);
  const [blockId, setBlockId] = useState("");
  const [focus, setFocus] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentRetry,setDocumentRetry]=useState(0);
  const needsDocuments=!!scope && scope!=="EKP";
  const [downloadingId, setDownloadingId] = useState("");

  useEffect(() => {
    if(!hydrated)return;
    const params = new URLSearchParams(window.location.search);
    const last=readTab<Term>(getStoredSession()?.user.id||"","term");
    const initialYear = STUDY_YEARS.find(({ id }) => id === params.get("year"))?.id || last?.year || settings.studyYear;
    if (initialYear) {
      setYear(initialYear);
      setFocus(registeredBlock(params.get("focus"))?.atlasId || "");
      setScope(altfragenExams(initialYear).find((exam) => exam === params.get("exam")) || null);
    }
  }, [hydrated,settings.studyYear]);

  const spring = year === "year2" && scope === "eMC2";
  const family = year === "year1" ? "year1" : year === "year2" ? (spring ? "mc2" : "mc1") : year === "year4" ? "ekp" : null;
  const selectedFamily=scope ? family : null;
  const [loadedFamily, setLoadedFamily] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setLoadedFamily("");
    setCatalogError("");
    setProtectedCatalogs([]);
    if (!access || !selectedFamily) return;
    let active = true;
    // A missing catalogue in another year must never hide this year's questions.
    void loadProtectedAltfragenSummaries(selectedFamily,true)
      .then(items => {
        if (!active) return;
        if (items.length && !items.some(item => item.assessment))
          throw new Error("Die Altfragen konnten nicht abgerufen werden. Bitte prüfe deine Anmeldung.");
        setProtectedCatalogs(items);
        setLoadedFamily(selectedFamily);
      })
      .catch((cause: unknown) => {
        if (active) setCatalogError(cause instanceof Error ? cause.message : "Die geschützten Kataloge konnten nicht geladen werden.");
      });
    return () => { active = false; };
  }, [access, selectedFamily, retry]);

  useEffect(() => {
    setProgress(getProgressSnapshot());

    function updateProgress() {
      setProgress(getProgressSnapshot());
    }

    window.addEventListener(PROGRESS_CHANGED_EVENT, updateProgress);
    return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, updateProgress);
  }, []);

  useEffect(() => {
    if (!access || !needsDocuments) {
      setDocuments([]);
      setDocumentsLoading(true);
      return;
    }

    let active=true;
    async function refreshDocuments() {
      setDocumentsError(false);
      setDocumentsLoading(true);
      try {
        const docs=await loadAltfragenDocuments({strict:true});
        if(active)setDocuments(docs);
      } catch {
        if(active)setDocumentsError(true);
      } finally {
        if(active)setDocumentsLoading(false);
      }
    }

    void refreshDocuments();
    window.addEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, refreshDocuments);
    return () => {active=false;window.removeEventListener(SUMMARY_DOWNLOADS_CHANGED_EVENT, refreshDocuments)};
  }, [access,needsDocuments,documentRetry]);

  useEffect(() => {
    if (!hydrated) return;
    let serial=0;
    async function refreshAccess(){
      const now=++serial;
      setCheckingAccess(true);
      setCheckedRequest(undefined);
      setAccessError(false);
      setAccess(false);
      setDownloaded("");
      setDocuments([]);
      setProtectedCatalogs([]);
      try {
        const allowed=await canAccessAltfragen({strict:true,student:profile, onRequest:request=>{
          if (serial===now && profile?.id===getStoredSession()?.user.id) setCheckedRequest(request);
        }});
        if(now===serial)setAccess(allowed);
      } catch {if(now===serial)setAccessError(true)}
      finally {if(now===serial)setCheckingAccess(false)}
    }
    function storage(e:StorageEvent){
      if(!e.key||e.key.includes("altfragen-password")||e.key==="atlas-supabase-session-v1")void refreshAccess();
    }
    void refreshAccess();
    const events=[ALTFRAGEN_ACCESS_CHANGED_EVENT,AUTH_SESSION_CHANGED_EVENT,PLAN_CHANGED_EVENT];
    for(const event of events)window.addEventListener(event,refreshAccess);
    window.addEventListener("storage",storage);
    return ()=>{
      serial++;
      for(const event of events)window.removeEventListener(event,refreshAccess);
      window.removeEventListener("storage",storage);
    };
  },[accessRetry,profile,hydrated]);

  const assessments = useMemo(
    () => protectedCatalogs
      .map((item) => item.assessment)
      .filter((assessment): assessment is AssessmentSummary => (
        !!assessment
        && assessment.active !== false
        && !isEkpSelfTest(assessment.id) && isAltfragenValue(assessment.block)
        && !isThreeDContent(assessment)
      )),
    [protectedCatalogs]
  );

  const exams = year ? altfragenExams(year) : [];
  const blockOptions = year && scope ? examBlocks(year,scope).map(block => block.atlasId) : [];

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
      && [assessment.title, assessment.lectureCode, assessment.subject || "", ...assessment.tags.filter(learningTag), ...altfragenCatalogBlocks(assessment).map(blockTitle)]
        .join(" ").toLocaleLowerCase("de-CH").includes(needle));
  }, [examCatalogs, blockId, query, scope, year]);

  const entries = year && scope ? examBlocks(year,scope).flatMap(block => {
    if (blockId && block.atlasId !== blockId) return [];
    const items = filtered.filter(item => {
      const ids = altfragenCatalogBlocks(item);
      return ids.length===1 && ids[0]===block.atlasId;
    });
    if (!items.length && query.trim() && !blockTitle(block.id).toLowerCase().includes(query.trim().toLowerCase())) return [];
    const count = items.reduce((total,item)=>total+item.questionCount,0);
    return [{block, items, status:count ? count+(count===1?" Frage":" Fragen")+" · "+scope : "Noch keine Fragen"}];
  }) : [];
  const mixed = filtered.filter(item=>altfragenCatalogBlocks(item).length>1);

  function chooseBlock(key: string) {
    setFocus(key);
    if (!year || !scope) return;
    const params = new URLSearchParams({year,exam:scope});
    const block = registeredBlock(key);
    if (block) params.set("focus",block.id);
    window.history.replaceState(null,"","/altfragen?"+params);
  }

  const filteredDocuments = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("de-CH");
    if (!year || !scope || scope === "EKP") return [];
    return documents.filter((document) => documentBlockIds(document).some((id) =>
      blockMatchesExam(id, year, scope) && (!blockId || id === blockId))
      && [document.title, document.description, document.fileName, document.blockTitle, ...documentBlockIds(document).map(blockTitle), semesterTitle(document.semester)]
        .join(" ").toLocaleLowerCase("de-CH").includes(needle));
  }, [blockId, documents, query, scope, year]);

  function selectExam(exam: AltfragenExamId | null, nextYear=year) {
    if (exam && exam!=="EKP" && exam!==scope) animateBlockGroup("past");
    setFocus("");
    const params=new URLSearchParams();
    if(nextYear) params.set("year",nextYear);
    if(exam) params.set("exam",exam);
    window.history.replaceState(null,"","/altfragen?"+params);
    setScope(exam);
    setBlockId("");
    setQuery("");
  }

  async function downloadDocument(document: AltfragenDocument) {
    setDownloadingId(document.id);
    setDownloaded("");
    setError("");
    try {
      await triggerSummaryDownload(document);
      setDownloaded(document.id);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Download nicht verfügbar.");
    } finally {
      setDownloadingId("");
    }
  }

  return (
    <main className="shell altfragen-library-shell" data-study-past id="top">
      <h1 className="sr-only">Altfragen</h1>
      {(!access || !entries.length) && <nav className="mobile-library-tabs mobile-only" aria-label="Fragenbereiche">
        <Link prefetch={false} href="/assessments">Übungen</Link>
        <Link prefetch={false} aria-current="page" className="is-active" href="/altfragen">Altfragen</Link>
      </nav>}

      {checkingAccess ? (
        <Pending shape="panel" label="Freigabe für Altfragen prüfen"/>
      ) : accessError ? (
        <div role="alert">Die Freigabe konnte nicht geprüft werden. Prüfe deine Verbindung.{" "}
        <button className="learn-link" type="button" onClick={()=>setAccessRetry(n=>n+1)}>Erneut versuchen</button></div>
      ) : !access ? (
        <AltfragenAccessPanel embedded initialRequest={checkedRequest} onUnlocked={()=>setAccessRetry(n=>n+1)}/>
      ) : (
        <>
          <section className="card mt-5 grid grid-cols-1 gap-5 p-4 md:gap-6 md:p-5">
            <div className="flex min-w-0 flex-col items-start gap-2 md:gap-2.5">
              <div className="eyebrow" id="altfragen-year">Studienjahr</div>
              <div className="study-filter-chips altfragen-scope-tabs max-sm:!flex-wrap max-sm:[&>button]:!flex-[1_0_45%]" role="group" aria-labelledby="altfragen-year">
                {STUDY_YEARS.map(({ id, label }) => (
                  <button key={id} type="button" className={year === id ? "is-active" : ""}
                    aria-pressed={year === id} onClick={() => { if (year !== id) { setYear(id); selectExam(null,id); } }}>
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
            ) : <p className="text-[var(--muted)]">Für dieses Studienjahr gibt es noch keine Altfragen. Wähle ein anderes Jahr.</p>)}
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
                aria-label="Altfragen suchen"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Altfragen suchen"
                spellCheck={false}
                type="search"
                value={query}
              />
              {blockOptions.length > 0 && <AtlasDropdown
                ariaLabel="Block filtern"
                value={blockId}
                onChange={key=>{setBlockId(key);chooseBlock(key);}}
                options={[
                  { value: "", label: "Alle Blöcke" },
                  ...blockOptions.map((value) => ({
                    value,
                    label: blockTitle(value)
                  }))
                ]}
              />}
            </div>}
          </section>

          {error && <div role="alert" className="card mt-5 border-red-300 p-4 text-red-600">{error}</div>}

          {year && scope && loadedFamily !== family && (
            <div className="mt-6">
              {catalogError ? <><p role="alert">{catalogError}</p>
                <button type="button" className="btn-secondary mt-3" onClick={() => setRetry(r=>r+1)}>Erneut laden</button>
              </> : <Pending shape="list" layout="cards" label="Altfragen laden"/>}
            </div>
          )}
          {year && scope && loadedFamily === family && <section className="mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow">{STUDY_YEARS.find(({ id }) => id === year)?.label}</p>
                <h2 className="text-3xl font-black">{examLabel(scope)}</h2>
              </div>
              {spring ? <span className="pill">{examCatalogs.length} von {semesterFour.length} Katalogen verfügbar</span>
                : <span className="pill">{filtered.length} {scope === "EKP"
                ? filtered.length === 1 ? "Katalog" : "Kataloge"
                : filtered.length === 1 ? "Übung" : "Übungen"}</span>}
            </div>
            {roundId && !query.trim() && !blockId && (
              <details className={styles.training}>
                <summary>Kurztraining · Gesamte Prüfung · {examLabel(scope)}</summary>
                <TrainingChoices key={roundId} id={roundId} progress={progress} sources={examCatalogs}
                  title={`Gesamte Prüfung · ${examLabel(scope)}`} altfragen />
              </details>
            )}
            {scope==="EKP" && filtered.length ? (
              <div className="ekp-catalog-grid">
                {filtered.map(item=><EkpCatalogCard key={item.id} assessment={item} progress={progress[item.id]}/>)}
              </div>
            ) : entries.length || mixed.length ? (
              <>
                <BlockBrowser area="past" selected={focus} entries={entries} onSelect={key=>{
                  if (!key && blockId) setBlockId("");
                  chooseBlock(key);
                }} onLocate={block=>{
                  setYear(block.studyYear);
                  setScope(block.exam);
                  setQuery("");
                  setBlockId("");
                  setFocus(block.atlasId);
                  window.history.replaceState(null,"",blockHref("past",block));
                }}>
                  {block=>{
                    const items=entries.find(e=>e.block===block)!.items;
                    return items.length ? items.map(item=><AltfragenAssessmentCard
                      key={item.id} assessment={item} progress={progress[item.id]}/>)
                      : <p role="status" className={styles.empty}>Für diesen Block sind noch keine Altfragen freigegeben.</p>;
                  }}
                </BlockBrowser>
                {!!mixed.length && <section className={styles.mixed}>
                  <h3>Blockübergreifende Altfragen</h3>
                  {mixed.map(item=><AltfragenAssessmentCard key={item.id} assessment={item} progress={progress[item.id]} mixed/>)}
                </section>}
              </>
            ) : (
              <div className="card p-8 text-center">
                <h3 className="text-2xl font-black">Keine passenden Altfragen</h3>
                <p className="mt-2 text-[var(--muted)]">
                  {query||blockId ? <button type="button" className="learn-link" onClick={()=>{setQuery("");setBlockId("")}}>Alle Filter löschen</button>
                    : "Für diese Prüfung gibt es noch keine interaktiven Altfragen."}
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
              {!documentsLoading && !documentsError && <span className="pill">{filteredDocuments.length} Dokumente</span>}
            </div>

            {documentsError ? <p role="alert">Die Dokumente konnten nicht geladen werden.{" "}
              <button type="button" className="learn-link" onClick={()=>setDocumentRetry(r=>r+1)}>Erneut versuchen</button></p> : documentsLoading ? (
              <Pending shape="list" layout="cards" label="Dokumente laden"/>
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
                                  <span key={block.id}>{blockTitle(block.canonicalBlockId || block.title)}</span>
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
                              aria-busy={downloadingId===document.id}
                              disabled={!!downloadingId}
                              aria-label={document.title+" herunterladen"}
                              onClick={() => void downloadDocument(document)}
                              title={downloadingId === document.id ? "Download läuft" : "Herunterladen"}
                              type="button"
                            >
                              <AtlasIcon name="download" />
                              <span>{downloadingId===document.id ? <Pending label="Dokument herunterladen"/> : "Laden"}</span>
                            </button>
                            {downloaded===document.id&&<p role="status">Download an den Browser übergeben.</p>}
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

function AltfragenAssessmentCard({ assessment, progress, mixed=false }: {
  assessment: AssessmentSummary; progress?: AssessmentProgress; mixed?:boolean;
}) {
  const seen = currentQuestionStats(assessment.questionIds, progress).filter(stat=>stat.seen>0).length;
  const total = assessment.questionCount;
  const percent = total ? Math.round(seen/total*100) : 0;
  return <Link href={`/assessment/${assessment.id}?origin=altfragen`} prefetch={false} className={styles.catalog}>
    <AtlasIcon name="archive" />
    <span>
      <strong>{mixed ? assessment.title : altfragenCatalogExam(assessment)+" · Altfragen"}</strong>
      <span>{seen} von {total} Fragen gesehen · {percent} %</span>
      <span className={styles.track}><i style={{width:percent+"%"}}/></span>
    </span>
    <span>Öffnen <AtlasIcon name="arrowRight" size={16}/></span>
  </Link>;
}
