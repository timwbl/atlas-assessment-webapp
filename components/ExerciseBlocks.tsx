"use client";

import { useMemo, type CSSProperties } from "react";
import { getAssessmentSubject } from "@/lib/assessmentCatalog";
import { blockColor } from "@/lib/blockColors";
import { formatBlockLabel } from "@/lib/blockLabels";
import { catalogInsights } from "@/lib/examInsights";
import type { SummaryBlock } from "@/lib/summaryDownloads";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { blockIcons } from "./blockIcons";
import styles from "./Library.module.css";

type Block = [string, AssessmentSummary[]];
type Props = {
  groups: Block[];
  blocks: SummaryBlock[];
  progress: Record<string, AssessmentProgress>;
  free: boolean;
  selected?: Block;
  onSelect?: (id: string, keyboard: boolean) => void;
};

// Some early semesters have no editorial block titles. Show actual subjects
// represented in the block instead of guessing an official name.
function blockTopics(block: SummaryBlock | undefined, items: AssessmentSummary[]) {
  if (block?.subtitle) return block.subtitle;
  const counts = new Map<string, number>();
  for (const item of items) {
    const subject = getAssessmentSubject(item);
    if (subject && subject !== "Sonstiges") counts.set(subject, (counts.get(subject) || 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name)
    .join(" · ");
}

export function ExerciseBlocks({ groups, blocks, progress, free, selected, onSelect }: Props) {
  const entries = useMemo(
    () =>
      (selected ? [selected] : groups).map(([id, items]) => {
        const block = blocks.find((b) => (b.canonicalBlockId || b.title.toLowerCase().replace(" ", "")) === id);
        const score = free || !items.length ? undefined : catalogInsights(items, progress);
        const total = items.reduce((n, item) => n + item.questionCount, 0);
        return {
          id,
          label: block?.title || formatBlockLabel(items[0]?.block || id),
          topic: blockTopics(block, items),
          count: items.length,
          total,
          readiness: score?.index,
          started: !!score?.totals.seen,
        };
      }),
    [groups, blocks, progress, free, selected],
  );

  return (
    <div
      role="group"
      aria-label={selected ? "Gewählter Block" : entries.some(e => e.count) ? "Nach Block filtern" : "Semesterblöcke"}
      className={styles.blocks}
      data-semester={blocks[0]?.semester}
      data-selected={!!selected}
      data-count={entries.length}
    >
      {entries.map(({ id, label, topic, count, total, readiness, started }) => {
        const exercises = count + (count === 1 ? " Übung" : " Übungen");
        const level =
          !count ? (
            <span className={styles.blockStatus}>Noch keine Übungen</span>
          ) : readiness === undefined ? (
            <span className={styles.blockStatus}>
              {total.toLocaleString("de-CH")} {total === 1 ? "Frage" : "Fragen"}
            </span>
          ) : (
            <span className={styles.blockStatus} data-readiness={readiness}>
              <span>
                Readiness <b>{readiness}/100</b>
                {!started && " · Startwert"}
              </span>
            </span>
          );
        const style = { "--course": blockColor(id) } as CSSProperties;
        const icon = (
          <span className={styles.blockIcon} aria-hidden="true">
            {readiness !== undefined && (
              <svg viewBox="0 0 52 52" fill="none" strokeWidth={3.4} focusable="false">
                <circle cx={26} cy={26} r={23} stroke="var(--atlas-hairline)" />
                <circle
                  cx={26}
                  cy={26}
                  r={23}
                  pathLength={100}
                  stroke="var(--course)"
                  strokeLinecap={readiness > 2 && readiness < 98 ? "round" : "butt"}
                  strokeDasharray={readiness + " 100"}
                  transform="rotate(-90 26 26)"
                />
              </svg>
            )}
            <AtlasIcon name={blockIcons[id] || "book"} size={24} />
          </span>
        );
        if (selected)
          return (
            <div key={id} className={styles.blockHeading} style={style}>
              {icon}
              <div>
                <h2>{label}</h2>
                {topic && <span>{topic}</span>}
              </div>
              {level}
            </div>
          );
        if (!count) return (
          <div key={id} className={styles.blockChoice} style={style} data-block={id} data-empty>
            {icon}
            <strong className={styles.blockName}>{label}</strong>
            <span className={styles.blockTopic}>{topic}</span>
            {level}
          </div>
        );
        return (
          <button
            key={id}
            type="button"
            className={styles.blockChoice}
            onClick={(event) => onSelect?.(id, event.detail === 0)}
            style={style}
            data-block={id}
          >
            {icon}
            <span className={styles.blockName}>
              <strong>{label}</strong>
              <span>{exercises}</span>
            </span>
            <span className={styles.blockTopic}>{topic}</span>
            {level}
            <AtlasIcon className={styles.blockArrow} name="chevronRight" size={18} />
          </button>
        );
      })}
    </div>
  );
}
