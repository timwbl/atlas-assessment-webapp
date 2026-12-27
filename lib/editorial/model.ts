import {
  blockIdForContent,
  examForBlock,
  semesterConfig,
  semestersForStudyYear,
  STUDY_YEARS,
} from "../studyProgram";
import { ekpCatalog, isEkpSelfTest, isEkpPractice } from "../ekpAltfragen";
import { managedCatalog } from "../managedAltfragen";
import { mc1Catalog, yearOneCatalogIds } from "../mc1Altfragen";
import type { Assessment, AssessmentQuestion, QuestionReviewStatus } from "../types";
import type { QuestionReport } from "../questionReports";
import type { QuestionQualityFlag as Flag } from "../questionQuality";

export const blockChoices = STUDY_YEARS.filter((y) => y.available).flatMap(({ id }) =>
  semestersForStudyYear(id).flatMap((term) =>
    Object.values(semesterConfig(term, id)?.exams || {}).flatMap(
      (exam) => exam?.blocks.map((b) => b.replace(/^j(\d+)-/, "J$1 ").replace(/block(\d+[ab]?)$/, "Block $1")) || [],
    ),
  ),
);
export const ruleVersion = "2026.12.25";
export type Group = "Übung" | "Altfrage" | "EKP-Prüfung" | "EKP-Selbsttest";
export function family(id: string): Group {
  if (ekpCatalog(id)) return isEkpSelfTest(id) ? "EKP-Selbsttest" : "EKP-Prüfung";
  return mc1Catalog(id) || managedCatalog(id) || yearOneCatalogIds.includes(id) ? "Altfrage" : "Übung";
}
export function identity(id: string, q: string) {
  return JSON.stringify([family(id), id, q]);
}
export function study(a: Pick<Assessment, "id" | "title" | "block" | "lectureCode">) {
  if (isEkpPractice(a.id) && a.block === "EKP") return { year: "J4", term: "EKP", exam: "EKP", block: "", scope: "EKP" };
  if (ekpCatalog(a.id)) return { year: "J4", term: "EKP", exam: "EKP", block: "", scope: "EKP" };
  const blocks = mc1Catalog(a.id)?.blocks;
  const yearOne = yearOneCatalogIds.indexOf(a.id);
  const id = blocks?.[0] || managedCatalog(a.id)?.blockId || (yearOne >= 0 ? "block" + (yearOne + 1) : blockIdForContent(a));
  const exam = id ? examForBlock(id) : null;
  for (const y of STUDY_YEARS.filter((y) => y.available)) {
    for (const sem of semestersForStudyYear(y.id)) {
      const config = semesterConfig(sem, y.id);
      if (id && exam && config?.exams[exam]?.blocks.includes(id)) {
        const year = "J" + y.id.slice(-1);
        const block = blocks && blocks.length > 1 ? "" : id;
        return {
          year,
          term: config.label.replace(". Semester", ". Fachsemester"),
          exam,
          block,
          scope: block ? year + " · Block " + block.replace(/^.*block/, "") : year + " · Querschnitt",
        };
      }
    }
  }
  return { year: "Unbekannt", term: "Unbekannt", exam: "Unbekannt", block: "", scope: "Ohne Zuordnung" };
}
export const defaults = {
  shuffle: true,
  order: "standard",
  limit: 0,
  mode: "training",
  feedback: "sofort",
  minCases: 30,
  threshold: 25,
  weight: 1,
  profile: "Standard",
  template: "Bestand",
};
export type Settings = typeof defaults;
export type Rules = Record<string, Partial<Settings>>;
export const settingInfo: Record<keyof Settings, [string, string, (string[] | number[])?]> = {
  shuffle: ["Optionen mischen", "Text, Lösung und Begründung bleiben verbunden.", ["ja", "nein"]],
  order: ["Fragenauswahl", "Gilt für neue, reguläre Runden.", ["standard", "zufällig", "Reihenfolge"]],
  limit: ["Rundengrösse", "0 übernimmt die ganze Serie. Individuelle Auswahl geht vor.", [0, 200]],
  mode: [
    "Startmodus",
    "Vorauswahl bei neuen Runden. In der Prüfung erst nach Abgabe auflösen.",
    ["training", "exam"],
  ],
  feedback: ["Feedback im Training", "Die Prüfung bleibt bis zur Abgabe verdeckt.", ["sofort", "Abgabe"]],
  minCases: [
    "Mindestfallzahl",
    "Darunter gibt es keine statistische Priorisierung. Unter zehn Konten bleiben Werte geschützt.",
    [30, 500],
  ],
  threshold: [
    "Warnschwelle in %",
    "Hinweis bei tiefer Erstlösungsquote für leichte und mittlere Aufgaben.",
    [5, 60],
  ],
  weight: [
    "Gewichtung",
    "Gewichtet didaktische Befunde bei gleicher Reichweite, Meldezahl und gleichem Alter.",
    [1, 5],
  ],
  profile: [
    "Regelprofil",
    "Originaltreue stellt formale Hinweise zurück. Technische Prüfungen bleiben aktiv.",
    ["Standard", "Originaltreue"],
  ],
  template: [
    "Serienvorlage",
    "Zielverteilung in der Abdeckung für 20er-Serien.",
    ["Bestand", "Klassisch 15/5", "J2 12/8", "Sonderserie"],
  ],
};
export function scopes(a: Assessment, q?: string) {
  const { year, term, block, exam } = study(a);
  return [
    ["global", "Global"],
    ["year/" + year, year],
    ["term/" + year + "/" + term, year + " · " + term],
    ...(block
      ? [["block/" + block, study(a).scope]]
      : [["series/" + year + "/" + exam, year + " · " + exam + " · ohne Einzelblock"]]),
    ["set/" + a.id, a.lectureCode + " · " + a.title],
    ...(q ? [["question/" + identity(a.id, q), "Einzelfrage"]] : []),
  ];
}
export function lockedSettings(a: Assessment): (keyof Settings)[] {
  if (family(a.id) !== "Übung") return ["profile", "template", "limit", "order"];
  return a.questions.length === 20 ? [] : ["template"];
}
export function effective(rules: Rules, a: Assessment, q?: string) {
  const values = { ...defaults };
  if (isEkpPractice(a.id)) { values.order = "zufällig"; values.limit = 20; }
  const origins: Record<string, string> = {};
  if (family(a.id) !== "Übung") {
    values.profile = "Originaltreue";
    values.template = "Sonderserie";
  } else if (a.questions.length !== 20) values.template = "Sonderserie";
  else if (a.questions.filter((x) => x.type === "KPRIM").length === 8) values.template = "J2 12/8";
  else if (a.questions.filter((x) => x.type === "KPRIM").length === 5) values.template = "Klassisch 15/5";
  for (const [key, label] of scopes(a, q)) {
    const fields = { ...rules[key] };
    for (const key of lockedSettings(a)) delete fields[key];
    Object.assign(values, fields);
    for (const k of Object.keys(fields)) origins[k] = label;
  }
  return { values, origins };
}
export function validSetting(key: keyof Settings, value: unknown) {
  const limits = settingInfo[key]?.[2];
  if (!limits) return false;
  if (value === null) return true;
  if (key === "shuffle") return typeof value === "boolean";
  if (typeof limits[0] === "number")
    return (
      typeof value === "number" && Number.isInteger(value) && value >= limits[0] && value <= Number(limits[1])
    );
  return typeof value === "string" && (limits as string[]).includes(value);
}
export type Review = {
  status: QuestionReviewStatus;
  accepted: Record<string, string>;
  reason: string;
  when: string;
  actor: string;
  due?: string;
  action: string;
  version: string;
  legacy?: string;
  owner?: string;
};
export type Evidence = {
  source: string;
  anki: string;
  comparison: string;
  date: string;
  options?: Record<string, string>;
  checked?: string;
};
export type Entry = {
  at: string;
  start?: string;
  actor: string;
  reason: string;
  action: string;
  q: string;
  changes: string[];
  proof?: string;
  version?: string;
  reports?: string[];
  until?: string;
};
export type SetState = {
  revision: number;
  created?: string;
  original?: string;
  published?: string;
  draft?: string;
  changed?: string[];
  draftErrors?: number;
  evidence?: Record<string, Evidence>;
  pending?: { version: string; start: string; end: string };
  paused?: string[];
  hidden?: boolean;
  history: Entry[];
};
export type Manifest = {
  sets: Record<string, SetState>;
  reviews: Record<string, Review>;
  rules: Rules;
  ruleLog: Entry[];
  ruleRevision: number;
  resolved: Record<string, { stamp: string; reason: string; at: string; actor: string }>;
};
export type Stats = {
  n: number;
  rate: number;
  mean: number;
  first: number;
  repeat: number;
  open: number;
  part: number;
  full: number;
  half: number;
  zero: number;
  options: Record<string, { chosen: number; missing: number; yes: number; no: number }>;
  correlation: number | null;
  comparable: number;
  confidentWrong: number | null;
  seconds: number | null;
  accountCount: number;
};
export type Row = ReturnType<typeof study> & {
  key: string;
  id: string;
  q: string;
  version: string;
  title: string;
  code: string;
  kind: Group;
  subject: string;
  stem: string;
  type: string;
  index: number;
  priority: number;
  reason: string;
  flags: Flag[];
  allFlags: Flag[];
  status: string;
  count: number;
  reasons: string[];
  first: string;
  modified: string;
  owner: string;
  due: string;
  open: boolean;
  ready: boolean;
  pending: boolean;
  backlog: boolean;
  legacy: boolean;
  hidden: boolean;
  paused: boolean;
  difficulty: string;
  bloom: string;
  objectives: string[];
  concepts: string[];
  source: string;
  stats?: Pick<Stats, "n" | "rate">;
  signal: boolean;
  changedSignal: boolean;
  weight: number;
};
export type Filters = Record<string, string>;
export type SetSummary = ReturnType<typeof study> & {
  id: string;
  title: string;
  code: string;
  version: string;
  kind: Group;
  size: number;
  blocked: number;
  pending: boolean;
  legacy: boolean;
  active: boolean;
  template: string;
  goals: { id: string; text: string }[];
};
export type Data = {
  time: string;
  warnings: string[];
  reportsAvailable: boolean;
  statsAvailable: boolean;
  sets: SetSummary[];
  total: number;
  open: number;
  urgent: number;
  reports: number;
  reported: number;
  pending: number;
  flags: number;
  years: { year: string; total: number; open: number; urgent: number }[];
  recent: (Entry & { id: string; title: string })[];
  scheduled: { title: string; id: string; start: string; end: string }[];
  orphan: number;
  checked: number;
  backlog: number;
  allTrue: number;
  allFalse: number;
  kprim: number;
};
export type ListResult = {
  selection: string;
  data: Data;
  rows: Row[];
  total: number;
  page: number;
  facets: Record<string, string[]>;
  reports: number;
  findings: number;
  matched: string[];
  next?: string;
  error?: string;
};
export type Detail = {
  row: Row;
  assessment: Assessment;
  draft?: Assessment;
  state: SetState;
  review?: Review;
  reports: QuestionReport[];
  reportStamp: string;
  rules: Rules;
  ruleRevision: number;
  errors: string[];
  issues: Record<string, string[]>;
  stats?: Stats;
  previous?: Stats;
  unversioned?: number;
  time: string;
  signatures: Record<string, string>;
};
export const pageSize = 25;
export const labels: Record<string, string> = {
  reviewed: "Geprüft",
  verified: "Verifiziert",
  draft: "Entwurf",
  needs_review: "Prüfen",
  defer: "Zurückgestellt",
  refer: "Fachprüfung",
  mark: "Vorgemerkt",
  accept: "Akzeptiert",
  reopen: "Erneut offen",
  correct: "Korrektur",
  note: "Notiz",
  publish: "Freigabe",
  restore: "Wiederherstellung",
  resolve: "Meldung erledigt",
  pause: "Pause",
  resume: "Aktiv",
  save: "Entwurf",
  schedule: "Geplant",
  archive: "Archiviert",
  activate: "Aktiviert",
  create: "Set angelegt",
  import: "Übernahme",
  cancel: "Plan aufgehoben",
  cancelled: "Vor Start aufgehoben",
  discard: "Entwurf verworfen",
};
export function changedFields(a: AssessmentQuestion | undefined, b: AssessmentQuestion | undefined) {
  if (!a || !b) return ["Fragenbestand"];
  return Object.keys({ ...a, ...b }).filter(
    (k) =>
      JSON.stringify(a[k as keyof AssessmentQuestion]) !== JSON.stringify(b[k as keyof AssessmentQuestion]),
  );
}
