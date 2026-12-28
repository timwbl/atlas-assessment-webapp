"use client";

import { useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { areaLabel, matchesPsychology, psychologyGroups, type PsychologyBlock } from "@/lib/psychologyCatalog";
import { catalogInsights } from "@/lib/examInsights";
import { PsychologyBlockBrowser } from "../BlockBrowser";
import { ReadinessRing } from "../ReadinessRing";
import { AtlasIcon, type AtlasIconName } from "../AtlasIcon";
import { AtlasDropdown } from "../ui/AtlasDropdown";
import library from "../Library.module.css";
import styles from "./Workspace.module.css";

type Progress = Readonly<Record<string, AssessmentProgress>>;
type Props = {
  catalog: AssessmentSummary[];
  progress?: Progress;
  showProgress?: boolean;
  adminRow?: (item: AssessmentSummary) => ReactNode;
};

// Key colours by subject so partial releases and searches keep the same gradient.
const subjects = new Map<string, {icon: AtlasIconName; color: string}>([
  ["standards", {icon: "shield",      color: "#50810f"}],
  ["irt",       {icon: "itemCurve",   color: "#168246"}],
  ["cfa",       {icon: "factorModel", color: "#008269"}],
  ["mtmm",      {icon: "matrix",      color: "#007c88"}],
  ["fairness",  {icon: "scale",       color: "#066da9"}],
  ["krit",      {icon: "target",      color: "#305bc5"}],
  ["ml",        {icon: "neuro",       color: "#5840b4"}],
]);

function Lecture({ item, progress, showProgress }: {item: AssessmentSummary; progress: Progress; showProgress?: boolean}) {
  const p = progress[item.id];
  const {totals, index: score} = catalogInsights([item], progress);
  const index = totals.seen ? score : 0;
  const attempts = p?.attempts.length ?? 0;
  return (
    <Link className={styles.lecture} href={"/psychology/assessment/" + item.id} prefetch={false} data-lecture-id={item.id}>
      {showProgress && <ReadinessRing score={index} label={"Readiness " + item.lectureCode + " · " + index + " von 100"} />}
      <div>
        <span className={styles.code}>{item.lectureCode}</span>
        <h3>{item.title}</h3>
        <p>{totals.seen} von {item.questionCount} gesehen{p?.activeSession ? " · Runde offen" : ""}</p>
        {showProgress && attempts > 0 && <p>{attempts} {attempts === 1 ? "Runde" : "Runden"} · Zuletzt {p.lastScore} % · Bestwert {p.bestScore} %</p>}
        {!showProgress && <progress max={item.questionCount} value={totals.seen} aria-label={"Gesehene Fragen " + item.lectureCode} />}
      </div>
      <AtlasIcon name="chevronRight" size={17} />
    </Link>
  );
}

function Group({ block, progress, showProgress, adminRow }: Omit<Props, "catalog"> & {block: PsychologyBlock}) {
  const params = useSearchParams();
  const selected = params.get("gebiet") || "";
  const entries = block.areas.map(({ key, placement: x, items }) => {
    const totals = progress && catalogInsights(items, progress).totals;
    return {
      block: {id: key, atlasId: key, name: areaLabel(x), label: "Fachgebiet " + x.areaOrder,
        ...(subjects.get(x.areaId) ?? {icon: "book" as const, color: "var(--atlas-blue)"})},
      status: <>{items.length} {items.length === 1 ? "Vorlesung" : "Vorlesungen"}
        {totals && " · " + totals.seen + "/" + totals.total + " gesehen"}</>
    };
  });
  return (
    <section className={styles.course} aria-label={block.title} data-psychology-block={block.id}>
      <PsychologyBlockBrowser entries={entries} selected={selected} onSelect={area => choose(block.id, area)}>
        {(focus) => block.areas.find(area => area.key === focus.id)!.items.map((item) =>
          adminRow ? adminRow(item) : <Lecture item={item} key={item.id} progress={progress || {}} showProgress={showProgress} />
        )}
      </PsychologyBlockBrowser>
    </section>
  );
}

// Keep links shareable and route-local. Never change a medical semester preference.
function choose(course: string, area = "") {
  const url = new URL(window.location.href);
  url.searchParams.set("kurs", course);
  if (area) url.searchParams.set("gebiet", area);
  else url.searchParams.delete("gebiet");
  window.history.replaceState(null, "", url);
}

export function CourseBrowser({ catalog, ...props }: Props) {
  const params = useSearchParams();
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const {blocks} = psychologyGroups(catalog);
  const requested = params.get("gebiet");
  const current = blocks.find(b => b.areas.some(a => a.key === requested))
    || blocks.find(b => b.id === params.get("kurs")) || blocks[0];
  const searchable = !props.adminRow && !props.showProgress;
  const filtered = catalog.filter(a => (!a.psychology || a.psychology.blockId === current?.id)
    && matchesPsychology(a, search));
  const {blocks: visible, legacy} = psychologyGroups(filtered);
  return (
    <>
      {(current || searchable) && <div className={styles.courseTools}>
        {current && <div className={library.bar}>
          <AtlasDropdown ariaLabel={"Fachsemester ändern, " + current.title}
            value={current.id} options={blocks.map(b => ({value: b.id, label: b.title}))}
            onChange={id => { setSearch(""); choose(id); }} />
        </div>}
        {searchable && <div className={library.search}>
          <Search size={18} aria-hidden />
          <input ref={input} type="search" aria-label="Übungen durchsuchen" placeholder="Vorlesung oder Thema"
            value={search} onChange={event => setSearch(event.target.value)} />
          {search && <button type="button" className={library.clear} aria-label="Suche löschen"
            onClick={() => { setSearch(""); input.current?.focus(); }}><AtlasIcon name="x" size={17} /></button>}
        </div>}
      </div>}
      {searchable && <p className={styles.result} role="status">
        {search.trim() ? filtered.length ? filtered.length + " Treffer" : "Keine passende Übung gefunden." : ""}
      </p>}
      {visible.map(block => <Group key={block.id} block={block} {...props} />)}
      {!!legacy.length && <section className={"card " + styles.stack}>
        <h2>Weitere Übungen</h2>
        {legacy.map((item) => props.adminRow ? props.adminRow(item)
          : <Lecture key={item.id} item={item} progress={props.progress || {}} showProgress={props.showProgress} />)}
      </section>}
    </>
  );
}

export function CourseOptions({catalog}: Pick<Props,"catalog">) {
  const {blocks, legacy} = psychologyGroups(catalog);
  const option = (item: AssessmentSummary) => <option value={item.id} key={item.id}>{item.lectureCode} · {item.title}</option>;
  return <>{blocks.flatMap(b => b.areas.map(a =>
    <optgroup label={b.title + " · " + areaLabel(a.placement)} key={a.key}>{a.items.map(option)}</optgroup>
  ))}{legacy.map(option)}</>;
}
