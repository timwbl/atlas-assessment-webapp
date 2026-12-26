"use client";

import { useMemo, type ReactNode } from "react";
import { registeredBlock, type StudyBlock } from "@/lib/blockRegistry";
import { catalogInsights } from "@/lib/examInsights";
import type { AssessmentProgress, AssessmentSummary } from "@/lib/types";
import { BlockBrowser } from "./BlockBrowser";

type Props = {
  groups: [string, AssessmentSummary[]][];
  progress: Record<string, AssessmentProgress>;
  free: boolean;
  selected: string;
  onSelect: (key: string) => void;
  onLocate: (block: StudyBlock) => void;
  children: ReactNode;
};

export function ExerciseBlocks({ groups, progress, free, selected, onSelect, onLocate, children }: Props) {
  const entries = useMemo(
    () =>
      groups.flatMap(([key, items]) => {
        const block = registeredBlock(key);
        if (!block) return [];
        const score = free || !items.length ? null : catalogInsights(items, progress);
        const count = items.length;
        return [
          {
            block,
            status: count ? (
              <>
                {count} {count === 1 ? "Übung" : "Übungen"}
                {score && (
                  <span data-readiness={score.index}>
                    {" · "}Readiness {score.index}/100{!score.totals.seen && " · Startwert"}
                  </span>
                )}
              </>
            ) : (
              "Noch keine Übungen"
            ),
          },
        ];
      }),
    [groups, progress, free],
  );
  return (
    <BlockBrowser area="exercises" entries={entries} selected={selected} onSelect={onSelect} onLocate={onLocate}>
      {() => children}
    </BlockBrowser>
  );
}
