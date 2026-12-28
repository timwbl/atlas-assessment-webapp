"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { areaLabel, psychologyGroups, type PsychologyBlock } from "@/lib/psychologyCatalog";
import { catalogInsights } from "@/lib/examInsights";
import { PsychologyBlockBrowser } from "../BlockBrowser";
import { ReadinessRing } from "../ReadinessRing";
import { AtlasIcon, type AtlasIconName } from "../AtlasIcon";
import styles from "./Workspace.module.css";

type Progress = Readonly<Record<string, AssessmentProgress>>;
type Props = {
  catalog: AssessmentSummary[];
  progress?: Progress;
  showProgress?: boolean;
  adminRow?: (item: AssessmentSummary) => ReactNode;
};

const icons: Record<string, AtlasIconName> = {
  standards: "shield", irt: "chart", cfa: "layers", mtmm: "group",
  fairness: "scale", krit: "target", ml: "epidemiology"
};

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
  const [selected, select] = useState(params.get("gebiet") || "");
  const entries = block.areas.map(({ key, placement: x, items }) => {
    const totals = progress && catalogInsights(items, progress).totals;
    return {
      block: {id: key, atlasId: key, color: "var(--atlas-blue)", name: areaLabel(x),
        label: block.title, icon: Object.hasOwn(icons, x.areaId) ? icons[x.areaId] : "book" as AtlasIconName},
      status: <>{items.length} {items.length === 1 ? "Vorlesung" : "Vorlesungen"}
        {totals && " · " + totals.seen + "/" + totals.total + " gesehen"}</>
    };
  });
  return (
    <section className={styles.course} aria-label={block.title} data-psychology-block={block.id}>
      <h2>{block.title}</h2>
      <PsychologyBlockBrowser entries={entries} selected={selected} onSelect={select}>
        {(focus) => block.areas.find(area => area.key === focus.id)!.items.map((item) =>
          adminRow ? adminRow(item) : <Lecture item={item} key={item.id} progress={progress || {}} showProgress={showProgress} />
        )}
      </PsychologyBlockBrowser>
    </section>
  );
}

export function CourseBrowser({ catalog, ...props }: Props) {
  const {blocks, legacy} = psychologyGroups(catalog);
  return (
    <>
      {blocks.map(block => <Group key={block.id} block={block} {...props} />)}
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
