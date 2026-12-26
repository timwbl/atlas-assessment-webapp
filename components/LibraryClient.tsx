"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "./LearningLink";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isEkpSelfTest } from "@/lib/ekpAltfragen";
import { availableAssessmentSubjects, getAssessmentSubject } from "@/lib/assessmentCatalog";
import { searchLectures } from "@/lib/lectureSearch";
import { blockColor } from "@/lib/blockColors";
import { formatBlockLabel } from "@/lib/blockLabels";
import { currentPlan } from "@/lib/plusClient";
import { currentQuestionStats } from "@/lib/currentQuestionStats";
import { readTab, termQuery, writeTab } from "@/lib/learningLocation";
import {
  blockIdForContent,
  examLabel,
  matchesStudyProfile,
  semesterConfig,
  settingsForSemester,
  studyProfileForLegacyId,
  type ExamId,
} from "@/lib/studyProgram";
import { blockPoolId, exerciseExamFilter } from "@/lib/practicePool";
import { blocksForSemester } from "@/lib/summaryDownloads";
import type { AssessmentSummary } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import { ExerciseTerm, useExerciseTerm } from "./ExerciseTerm";
import { ExerciseBlocks } from "./ExerciseBlocks";
import { ExerciseExamTraining } from "./ExerciseExamTraining";
import { BlockReadinessCard } from "./BlockReadinessCard";
import { useMobileLearningData } from "./mobile/useMobileLearningData";
import { useUserStudyContext } from "./study/UserStudyProvider";
import styles from "./Library.module.css";

const PAGE_SIZE = 12;
type Filter = { q: string; block: string; subject: string; exam?: ExamId | null; page: number };
type Position = { id: string; query: string; scroll: number; from?: "dashboard" };
type Term = ReturnType<typeof useExerciseTerm>;

export function LibraryClient() {
  const term = useExerciseTerm();
  const { hydrated } = useUserStudyContext();
  return (
    <main className={"shell " + styles.page} id="top">
      <div className={styles.bar}>
        <h1 className="sr-only">Übungen</h1>
        <ExerciseTerm term={term} />
        <Link prefetch={false} className={styles.past} href={term.semester === "FS2027" ? "/altfragen?year=year2&exam=eMC2" : "/altfragen" + (term.year ? "?year=" + term.year : "")}>
          <AtlasIcon name="archive" size={18} /> Altfragen
        </Link>
      </div>
      {!hydrated && !term.semester ? (
        <div className={styles.series}>
          <Pending shape="list" layout="table" label="Fachsemester laden"/>
        </div>
      ) : term.year === "year3" ? (
        <p className={styles.notice} role="status">
          Für das 3. Studienjahr gibt es noch keine Übungen. Wähle oben ein anderes Studienjahr.
        </p>
      ) : !term.semester && term.year !== "year4" ? (
        <p className={styles.notice}>Wähle oben dein Fachsemester, um eine Vorlesung zu finden.</p>
      ) : (
        <Catalog term={term} key={[term.owner, term.year, term.semester].join(":")} />
      )}
    </main>
  );
}

function Catalog({ term }: { term: Term }) {
  const { owner, semester, year, params } = term;
  const { settings } = useUserStudyContext();
  const ekp = year === "year4";
  const data = useMobileLearningData({ includeBase: !!semester || ekp, includeEkp: ekp, semester: ekp ? "EKP" : semester, publicList: true });
  const profile = studyProfileForLegacyId(semester);
  const config = profile && semesterConfig(profile.semester, profile.studyYear);
  const [filters, setFilters] = useState<Filter>(() => {
    const saved = !params.toString() && readTab<Filter>(owner, "library-" + (semester || year));
    if (saved) return saved;
    const exam = params.get("exam");
    const key = params.get("block") || "";
    const match = semester && blocksForSemester(semester).find((b) => b.id === key);
    const block = match ? match.canonicalBlockId || match.title.toLowerCase().replace(" ", "") : key;
    return {
      q: params.get("q") || "",
      block,
      subject: params.get("subject") || "",
      exam: exam === "all" ? null : config?.defaultExamGroup.find((x) => x === exam),
      page: Math.max(1, Number.parseInt(params.get("page") || "1") || 1),
    };
  });
  const [expanded, setExpanded] = useState(false);
  const [training, setTraining] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const trainingToggle = useRef<HTMLButtonElement>(null);
  const restored = useRef(false);
  const focusPage = useRef<number | null>(null);
  const exam = exerciseExamFilter(semester, settings, filters.exam);
  const blocks = useMemo(() => (semester ? blocksForSemester(semester) : []), [semester]);
  const list = useMemo(() => {
    const p = studyProfileForLegacyId(semester);
    const selected = p ? settingsForSemester(settings, p.semester, p.studyYear) : { ...settings, studyYear: year };
    return data.allAssessments.filter((item) => matchesStudyProfile(item, selected));
  }, [semester, year, settings, data.allAssessments]);
  const groups = useMemo(() => {
    const ids = exam && config ? config.exams[exam]?.blocks : null;
    const map = new Map<string, AssessmentSummary[]>();
    // Keep the semester visible as lectures are released one block at a time.
    for (const { canonicalBlockId: id } of blocks) {
      if (semester === "FS2027" && id && (!ids || ids.includes(id))) map.set(id, []);
    }
    for (const item of list) {
      const id = blockIdForContent(item) || "EKP";
      if (ids && !ids.includes(id)) continue;
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(item);
    }
    return [...map].sort(([a], [b]) => a.localeCompare(b, "de", { numeric: true }));
  }, [list, exam, config, blocks, semester]);
  const subjects = useMemo(() => availableAssessmentSubjects(list), [list]);
  const candidates = useMemo(() => searchLectures(list, filters.q), [list, filters.q]);
  const permitted = useMemo(
    () => new Set(groups.flatMap(([id, items]) => (!filters.block || filters.block === id ? items : []))),
    [groups, filters.block],
  );
  const filtered = candidates.filter(
    (item) => permitted.has(item) && (!filters.subject || filters.subject === getAssessmentSubject(item)),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pageCount, filters.page);
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const searching = !!filters.q.trim();
  // Only the unsorted reading view groups consecutive lectures. Search
  // preserves global ranking and names the block on every matching link.
  const sections: { label: string; items: AssessmentSummary[] }[] = [];
  for (const item of rows) {
    const label = searching || ekp || !!filters.block ? "" : formatBlockLabel(item.block);
    const last = sections.at(-1);
    if (last && last.label === label) last.items.push(item);
    else sections.push({ label, items: [item] });
  }
  const activeBlock = groups.find(([id]) => id === filters.block);
  const free = currentPlan().mode === "free";
  const currentExam = exam && config && config.defaultExamGroup.length > 1 ? exam : null;
  const locked = !!(filters.block || filters.subject || currentExam);
  const showBlocks =
    !searching && !ekp && !filters.subject && groups.length > 0 && (!filters.block || !!activeBlock);
  const hasTraining = !free && permitted.size > 0;
  const showActive = !!(currentExam || filters.subject || (filters.block && !showBlocks));
  const change = (patch: Partial<Filter>) => {
    setTraining(false);
    const next = { ...filters, page: 1, ...patch };
    setFilters(next);
    const query = termQuery(term);
    if (next.q) query.set("q", next.q);
    if (next.block) query.set("block", next.block);
    if (next.subject) query.set("subject", next.subject);
    if (next.exam !== undefined) query.set("exam", next.exam || "all");
    if (next.page > 1) query.set("page", String(next.page));
    window.history.replaceState(null, "", "/assessments?" + query);
    writeTab(owner, "library-" + (semester || year), next);
  };
  function remember(id: string) {
    writeTab(owner, "return", { id, query: window.location.search, scroll: window.scrollY });
    writeTab(owner, "library-" + (semester || year), filters);
  }
  useLayoutEffect(() => {
    if (data.loading || restored.current) return;
    const position = readTab<Position>(owner, "return");
    if (!position) return;
    if (position.from === "dashboard" && !window.location.search) return;
    if (window.location.search && position.query !== window.location.search) return;
    const link = Array.from(document.querySelectorAll<HTMLElement>("[data-exercise]")).find(
      (e) => e.dataset.exercise === position.id,
    );
    if (position.id && !link) return;
    restored.current = true;
    const frame = requestAnimationFrame(() => {
      link?.focus({ preventScroll: true });
      window.scrollTo({ top: position.scroll, behavior: "instant" });
      if (link) {
        const r = link.getBoundingClientRect();
        if (r.bottom < 60 || r.top > innerHeight - 70) link.scrollIntoView({ block: "center" });
      }
      writeTab(owner, "return", null);
    });
    return () => {
      cancelAnimationFrame(frame);
      restored.current = false;
    };
  }, [data.loading, owner, semester, year, filtered.length]);
  useEffect(() => {
    const save = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.target.closest("[data-exercise]")) return;
      if (!event.target.closest("a[href]")) return;
      writeTab(owner, "library-" + (semester || year), filters);
      writeTab(owner, "return", { id: "", query: window.location.search, scroll: window.scrollY });
    };
    document.addEventListener("click", save, true);
    return () => document.removeEventListener("click", save, true);
  }, [filters, owner, semester, year]);
  useEffect(() => {
    if (!expanded && !training) return;
    function key(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open], [role=dialog], [role=listbox]")) return;
      if (expanded) {
        setExpanded(false);
        filterToggle.current?.focus({preventScroll:true});
      } else if (trainingToggle.current) {
        setTraining(false);
        trainingToggle.current.focus({preventScroll:true});
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [expanded, training]);
  // Apply a page change before paint. A queued frame could otherwise
  // override a scroll or focus change the reader made on the new page.
  useLayoutEffect(() => {
    if (focusPage.current !== page) return;
    focusPage.current = null;
    const result = document.getElementById("exercise-count");
    result?.focus({ preventScroll: true });
    result?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [page]);
  function go(n: number) {
    focusPage.current = n;
    change({ page: n });
  }
  function submit() {
    if (rows.length === 1) document.querySelector<HTMLAnchorElement>("[data-exercise]")?.click();
    else {
      input.current?.blur();
      document.querySelector<HTMLAnchorElement>("[data-exercise]")?.focus();
    }
  }
  if (showBlocks && !list.length && !activeBlock && !data.loading && !data.error && !data.stale) {
    return (
      <>
        <div className={styles.blockBar}><h2>Blöcke · {config?.defaultExamGroup[0]}</h2></div>
        <ExerciseBlocks groups={groups} blocks={blocks} progress={data.progress} free={free} />
      </>
    );
  }
  const practice = (
    <>
      {activeBlock && (
        <BlockReadinessCard id={blockPoolId(activeBlock[0])} catalogs={activeBlock[1]} progress={data.progress} />
      )}
      {(semester || ekp) && (
        <ExerciseExamTraining semester={semester || "EKP"} exam={exam} catalogs={list} progress={data.progress} />
      )}
    </>
  );
  return (
    <>
      {data.stale && (
        <p role="status">
          Gespeicherter Katalog. Die Liste ist möglicherweise veraltet.{" "}
          <button type="button" className="learn-link" onClick={data.retry}>
            Erneut laden
          </button>
        </p>
      )}
      <div className={styles.toolbar} role="search" aria-label="Übungen">
        <div className={styles.search}>
          <Search size={21} aria-hidden />
          <input
            ref={input}
            type="search"
            aria-label="Übungen suchen"
            placeholder={ekp ? "EKP-Katalog suchen" : "Titel, Fach oder Code"}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="search"
            enterKeyHint="search"
            value={filters.q}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && filters.q) {
                event.preventDefault();
                change({q:""});
              } else if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
            onChange={(event) => {
              setExpanded(false);
              change({ q: event.target.value });
            }}
          />
          {filters.q && (
            <button type="button" className={styles.clear} aria-label="Suche löschen"
              onMouseDown={event=>event.preventDefault()}
              onClick={()=>{ change({q:""}); input.current?.focus({preventScroll:true}); }}>
              <X aria-hidden size={18} />
            </button>
          )}
        </div>
        {!ekp && (
          <button
            type="button"
            ref={filterToggle}
            className={styles.filter}
            aria-expanded={expanded}
            aria-controls="exercise-filter"
            onClick={() => { setTraining(false); setExpanded(!expanded); }}
          >
            <SlidersHorizontal size={18} aria-hidden />
            Filter
          </button>
        )}
      </div>
      {!ekp && (
        <div id="exercise-filter" className={styles.filters} hidden={!expanded}>
          {config && config.defaultExamGroup.length > 1 && (
            <AtlasDropdown
              ariaLabel="Prüfung filtern"
              value={exam || ""}
              options={[
                { value: "", label: "Alle Prüfungen" },
                ...config.defaultExamGroup.map((id) => ({ value: id, label: examLabel(id) })),
              ]}
              onChange={(id: string) =>
                change({ exam: config.defaultExamGroup.find((x) => x === id) || null, block: "" })
              }
            />
          )}
          <AtlasDropdown
            ariaLabel="Block auswählen"
            value={filters.block}
            options={[
              { value: "", label: "Alle Blöcke" },
              ...groups.flatMap(([id, a]) => a.length ? [{ value: id, label: formatBlockLabel(a[0].block) }] : []),
            ]}
            onChange={(block) => change({ block })}
          />
          <AtlasDropdown
            ariaLabel="Fach filtern"
            value={filters.subject}
            options={[{ value: "", label: "Alle Fächer" }, ...subjects.map((s) => ({ value: s, label: s }))]}
            onChange={(subject) => change({ subject })}
          />
        </div>
      )}
      {showActive && (
        <div className={styles.active} aria-label="Aktive Filter">
          {currentExam && (
            <button type="button" onClick={() => change({ exam: null, block: "" })}>
              {examLabel(currentExam)} entfernen <X size={15} />
            </button>
          )}
          {filters.block && !showBlocks && (
            <button type="button" onClick={() => change({ block: "" })} aria-label="Blockfilter entfernen">
              {activeBlock ? formatBlockLabel(activeBlock[1][0]?.block || activeBlock[0]) : "Blockfilter"}
              <X size={15} />
            </button>
          )}
          {filters.subject && (
            <button
              type="button"
              onClick={() => change({ subject: "" })}
              aria-label={filters.subject + " entfernen"}
            >
              {filters.subject}
              <X size={15} />
            </button>
          )}
        </div>
      )}
      {ekp && list.length > 0 && (data.error || data.ekpFailed) && (
        <p className={styles.notice} role="status">
          {data.ekpFailed ? "Der Selbsttest ist gerade nicht erreichbar." : "Die Übungsfragen sind gerade nicht erreichbar."}{" "}
          <button className="learn-link" type="button" onClick={data.retry}>Erneut versuchen</button>
        </p>
      )}
      {data.loading ? (
        <div className={styles.series}>
          <Pending shape="list" layout="table" label="Übungen laden"/>
        </div>
      ) : (data.error || data.ekpFailed) && (!ekp || !list.length) ? (
        <div className={styles.notice} role="alert">
          {ekp ? "Die EKP-Kataloge sind gerade nicht erreichbar." : "Der Katalog konnte nicht geladen werden."}{" "}
          <button className="learn-link" type="button" onClick={data.retry}>
            Erneut versuchen
          </button>
        </div>
      ) : (
        <>
          {showBlocks && (
            <>
              <div className={styles.blockBar}>
                {activeBlock ? (
                  <button
                    id="exercise-blocks"
                    type="button"
                    aria-label="Alle Blöcke, Blockfilter entfernen"
                    onClick={(event) => {
                      change({ block: "" });
                      if (event.detail === 0)
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLElement>('[data-block="' + activeBlock[0] + '"]')
                            ?.focus({ preventScroll: true }),
                        );
                    }}
                  >
                    <AtlasIcon name="chevronLeft" size={17} /> Alle Blöcke
                  </button>
                ) : (
                  <h2 id="exercise-blocks" tabIndex={-1}>
                    Blöcke
                  </h2>
                )}
                {hasTraining && (
                  <button
                    type="button"
                    ref={trainingToggle}
                    aria-expanded={training}
                    aria-controls="exercise-training"
                    onClick={() => {setExpanded(false); setTraining((value) => !value);}}
                  >
                    <AtlasIcon name="play" size={17} /> Kurztraining <AtlasIcon name="chevronDown" size={16} />
                  </button>
                )}
              </div>
              {hasTraining && (
                <div id="exercise-training" hidden={!training}>
                  {training && practice}
                </div>
              )}
              <ExerciseBlocks
                groups={groups}
                blocks={blocks}
                progress={data.progress}
                free={free}
                selected={activeBlock}
                onSelect={(id, keyboard) => {
                  change({ block: id });
                  if (keyboard)
                    requestAnimationFrame(() =>
                      document.getElementById("exercise-blocks")?.focus({ preventScroll: true }),
                    );
                }}
              />
            </>
          )}
          <section aria-label="Suchergebnisse" className={styles.results}>
            <h2 id="exercise-count" tabIndex={-1} aria-live="polite" aria-atomic="true">
              {filtered.length} {filtered.length === 1 ? "Übung" : "Übungen"}
              {pageCount > 1 && (
                <span>
                  Seite {page} von {pageCount}
                </span>
              )}
            </h2>
            {sections.map(({ label, items }, index) => {
              const heading = "exercise-block-" + index;
              const compact = !searching && !ekp;
              return (
                <div key={label + index} className={styles.series} data-series={compact}>
                  {compact && (
                    <div className={styles.columns}>
                      {label ? (
                        <h3 id={heading}>
                          <i style={{ backgroundColor: blockColor(items[0].block) }} />
                          {label}
                        </h3>
                      ) : (
                        <span aria-hidden>Code</span>
                      )}
                      <span aria-hidden>Vorlesung</span>
                      <span aria-hidden>Fach</span>
                      <span aria-hidden>Stand</span>
                    </div>
                  )}
                  <ul aria-labelledby={label ? heading : undefined}>
                    {items.map((a, rowIndex) => {
                      const count = currentQuestionStats(a.questionIds, data.progress[a.id]).filter(
                        (s) => s.seen > 0,
                      ).length;
                      const active = data.progress[a.id]?.activeSession;
                      const subject = getAssessmentSubject(a);
                      const topic = !ekp && subject !== "Sonstiges" ? subject : "";
                      const n = a.questionCount;
                      const amount = n + (n === 1 ? " Frage" : " Fragen");
                      const seen = !count
                        ? amount
                        : count === n
                          ? (n > 1 ? "Alle " : "") + amount + " gesehen"
                          : count + " von " + amount + " gesehen";
                      const position = active?.questionOrder.length
                        ? "Frage " + (active.currentQuestionIndex + 1) + " von " + active.questionOrder.length
                        : "";
                      return (
                        <li key={a.id}>
                          <ExerciseLink item={a} onOpen={() => remember(a.id)}>
                            <span className={styles.code}>
                              {!ekp && searching && <i style={{ backgroundColor: blockColor(a.block) }} />}
                              {ekp ? "EKP" : a.lectureCode}
                              {!ekp && searching && <span>{formatBlockLabel(a.block)}</span>}
                              {!!label && rowIndex === 0 && (
                                <span className={styles.inlineBlock} aria-hidden="true">
                                  <i style={{ backgroundColor: blockColor(a.block) }} /> {label}
                                </span>
                              )}
                            </span>
                            <span className={styles.topic}>
                              <strong data-title>{ekp && isEkpSelfTest(a.id) ? "Selbsttestfragen" : a.title}</strong>
                              <span className={styles.meta}>
                                {topic && topic + " · "}
                                {position ? amount : seen}
                              </span>
                            </span>
                            {compact && <span className={styles.subject}>{topic}</span>}
                            {position ? (
                              <span className={styles.resume}>{position}</span>
                            ) : (
                              compact && (
                                <span className={styles.seen}>
                                  {count === n ? (n === 1 ? "1 Frage gesehen" : "Alle " + n + " gesehen") : seen}
                                </span>
                              )
                            )}
                            <AtlasIcon name="chevronRight" size={18} />
                          </ExerciseLink>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {!rows.length && (
              <div className={styles.notice}>
                <p>
                  {searching
                    ? "Keine Übung passt zu «" + filters.q + "»."
                    : "Für diese Auswahl sind noch keine Übungen verfügbar."}
                </p>
                {locked && (
                  <button
                    type="button"
                    className="learn-link"
                    onClick={() => change({ block: "", exam: null, subject: "" })}
                  >
                    {filters.block || currentExam ? "In allen Blöcken suchen" : "Fachfilter entfernen"}
                  </button>
                )}
              </div>
            )}
            {pageCount > 1 && (
              <nav className={styles.paging} aria-label="Weitere Übungen">
                <button type="button" disabled={page <= 1} onClick={() => go(page - 1)}>
                  Zurück
                </button>
                <button type="button" disabled={page >= pageCount} onClick={() => go(page + 1)}>
                  Weiter
                </button>
              </nav>
            )}
          </section>
          {!showBlocks && !free && list.length > 0 && (
            <details
              className={styles.practice}
              key={String(searching)}
              open={training}
              onToggle={(event) => setTraining(event.currentTarget.open)}
            >
              <summary>
                <AtlasIcon name="play" size={19} /> Kurztraining {ekp ? "EKP" : "zur Prüfung"}
                <AtlasIcon name="chevronDown" size={17} />
              </summary>
              {training && practice}
            </details>
          )}
        </>
      )}
    </>
  );
}

function ExerciseLink({
  item,
  children,
  onOpen,
}: {
  item: AssessmentSummary;
  children: React.ReactNode;
  onOpen: () => void;
}) {
  const href = "/assessment/" + encodeURIComponent(item.id);
  return (
    <Link
      href={href}
      data-exercise={item.id}
      prefetch={false}
      className={styles.row}
      onClick={onOpen}
    >
      {children}
    </Link>
  );
}
