import { isEkpSelfTest, isEkpExercise } from "./ekpAltfragen";
import { formatBlockLabel } from "./blockLabels";
import { practiceHistory } from "./practiceHistory";
import { practiceExamId, practiceHref, practiceScope, practiceTitle, matchesScope } from "./practicePool";
import { blockIdForContent, examForBlock } from "./studyProgram";
import { matchesReview } from "./training";
import type { AssessmentProgress, AssessmentSummary } from "./types";

type Progress = Record<string, AssessmentProgress>;
export function openRounds(items: AssessmentSummary[], progress: Progress) {
  const byId = new Map(items.map((a) => [a.id, a]));
  return Object.values(progress)
    .flatMap((row) => {
      const s = row.activeSession;
      if (!s?.questionOrder.length || s.assessmentId !== row.assessmentId) return [];
      const item = byId.get(s.assessmentId);
      const scope = practiceScope(s.assessmentId);
      if (!item && !(scope && items.some((a) => matchesScope(a, scope)))) return [];
      const ids = item ? new Set(item.questionIds) : null;
      if (ids && !s.contentVersion && !s.sourceVersions && s.questionOrder.some((id) => !ids.has(id))) return [];
      const position = Math.max(1, Math.min(s.questionOrder.length, s.currentQuestionIndex + 1));
      const name = item
        ? isEkpSelfTest(item.id)
          ? "EKP · Selbsttestfragen"
          : item.lectureCode + " · " + item.title
        : practiceTitle(scope!) + " · Kurztraining";
      const context = item
        ? formatBlockLabel(item.block)
        : scope!.year === "year1"
          ? "1. Studienjahr"
          : "2. Studienjahr";
      return [
        {
          id: s.assessmentId,
          name,
          context,
          label: "Frage " + position + " von " + s.questionOrder.length,
          mode: s.mode === "exam" ? "Prüfung" : s.mode === "review" ? "Wiederholung" : "Training",
          last: Date.parse(s.lastOpenedAt) || 0,
          href: practiceHref(s.assessmentId) + "?resume=1",
        },
      ];
    })
    .sort((a, b) => b.last - a.last);
}

export const reviewKinds = [
  {
    kind: "wrong",
    title: "Fehler wiederholen",
    singular: "offener Fehler",
    plural: "offene Fehler",
    unsure: false,
  },
  {
    kind: "weak",
    title: "Unsichere Fragen",
    singular: "unsicher oder geraten",
    plural: "unsicher oder geraten",
    unsure: true,
  },
  { kind: "marked", title: "Markierte Fragen", singular: "Markierung", plural: "Markierungen", unsure: false },
] as const;

export function studyActions(items: AssessmentSummary[], progress: Progress) {
  const history = practiceHistory(items, progress);
  const multiYear = new Set(items.map((a) => blockIdForContent(a)?.startsWith("j2-"))).size > 1;
  const groups = new Map<string, { label: string; items: AssessmentSummary[] }>();
  for (const item of items) {
    const block = blockIdForContent(item),
      exam = block && examForBlock(block);
    const year = block?.startsWith("j2-") ? "year2" : "year1";
    const id = exam ? practiceExamId(year, exam) : item.id;
    const scope = practiceScope(id);
    if (!isEkpExercise(id) && (!scope || !matchesScope(item, scope))) continue;
    const group = groups.get(id) || {
      label: exam ? (multiYear ? (year === "year1" ? "1. Jahr · " : "2. Jahr · ") : "") + exam : isEkpSelfTest(id) ? "EKP · Selbsttest" : "EKP · Übungsfragen",
      items: [],
    };
    group.items.push(item);
    groups.set(id, group);
  }
  const review = reviewKinds.flatMap((kind) =>
    [...groups].flatMap(([id, group]) => {
      const sources = group.items
        .map((a) => ({
          a,
          ids: a.questionIds.filter((q) =>
            matchesReview(progress[a.id]?.questionStats[q], kind.kind, kind.unsure),
          ),
        }))
        .filter((v) => v.ids.length);
      const count = sources.reduce((n, v) => n + v.ids.length, 0);
      if (!count) return [];
      const amount = Math.min(10, count);
      const url =
        practiceHref(id) +
        "?mode=training&quick=" +
        kind.kind +
        "&limit=" +
        amount +
        (kind.unsure ? "&focus=unsure" : "");
      const scope = isEkpExercise(id)
        ? ""
        : (kind.unsure ? " · " : " in ") + sources.length + (sources.length === 1 ? " Vorlesung" : " Vorlesungen");
      return [
        {
          id,
          kind: kind.kind,
          count,
          amount,
          exam: group.label,
          title: kind.title,
          detail: count + " " + (count === 1 ? kind.singular : kind.plural) + scope + " · " + group.label,
          label: amount + (amount === 1 ? " Frage üben" : " Fragen üben"),
          href: url,
        },
      ];
    }),
  );
  return { history, review, rounds: openRounds(items, progress) };
}
