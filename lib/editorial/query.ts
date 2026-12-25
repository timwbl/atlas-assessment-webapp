import { qualityFlagLabel } from "../questionQuality";
import { pageSize, type Row, type Filters, type Data, type SetSummary, type Manifest } from "./model";
export const facets = [
  "year",
  "term",
  "exam",
  "scope",
  "subject",
  "code",
  "id",
  "kind",
  "type",
  "objectives",
  "concepts",
  "difficulty",
  "bloom",
  "flags",
  "reasons",
  "status",
  "source",
  "version",
  "owner",
];
export function match(row: Row, f: Filters, now: number) {
  const view = f.view || "open";
  if (
    (view === "open" && !row.open) ||
    (view === "urgent" && (!row.open || row.priority > 2)) ||
    (view === "reports" && !row.count) ||
    (view === "checked" && !(["reviewed", "verified"].includes(row.status) && row.flags.length)) ||
    (view === "pending" && !row.pending) ||
    (view === "backlog" && !row.backlog) ||
    (view === "ready" && !row.ready) ||
    (view === "signal" && !row.changedSignal) ||
    (view === "paused" && !row.paused && !row.hidden) ||
    (view === "solution" && !row.reasons.includes("Lösung möglicherweise falsch")) ||
    (view === "j2" && !(row.year === "J2" && row.exam === "eMC1")) ||
    (view === "allTrue" && !row.allFlags.includes("all_true_kprim")) ||
    (view === "allFalse" && !row.allFlags.includes("all_false_kprim"))
  )
    return false;
  if (f.area === "assessments" && row.kind !== "Übung" && row.kind !== "EKP-Selbsttest") return false;
  if (f.area === "altfragen" && (row.kind === "Übung" || row.kind === "EKP-Selbsttest")) return false;
  if (f.age && (!row.first || now - Date.parse(row.first) < Number(f.age) * 86400000)) return false;
  for (const key of facets) {
    const v = row[key as keyof Row];
    if (f[key] && !(Array.isArray(v) ? (v as string[]).includes(f[key]) : v === f[key])) return false;
  }
  if (f.search) {
    const text = [
      row.stem,
      row.code,
      row.title,
      row.id,
      row.q,
      ...row.concepts,
      ...row.objectives,
      ...row.reasons,
      row.reason,
      row.subject,
    ]
      .join(" ")
      .toLowerCase();
    if (
      !f.search
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((w) => text.includes(w))
    )
      return false;
  }
  return true;
}
export function order(a: Row, b: Row) {
  return (
    a.priority - b.priority ||
    (b.stats?.n || 0) - (a.stats?.n || 0) ||
    b.count - a.count ||
    (a.first || "z").localeCompare(b.first || "z") ||
    b.weight - a.weight ||
    a.key.localeCompare(b.key)
  );
}
export function select(rows: Row[], f: Filters, now = Date.now()) {
  const filtered = rows.filter((r) => match(r, f, now));
  const by = f.sort as keyof Row;
  return filtered.sort((a, b) => {
    const x = by === "stats" ? a.stats?.rate : a[by],
      y = by === "stats" ? b.stats?.rate : b[by];
    const delta =
      !by || by === "priority"
        ? order(a, b)
        : typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x ?? "").localeCompare(String(y ?? ""), "de", { numeric: true }) || order(a, b);
    return f.desc === "yes" ? -delta : delta;
  });
}
export function paginate(selected: Row[], request: number, target?: string) {
  const index = target ? selected.findIndex((row) => row.key === target) : -1;
  const page =
    index >= 0
      ? Math.floor(index / pageSize)
      : Math.max(
          0,
          Math.min(Number.isSafeInteger(request) ? request : 0, Math.ceil(selected.length / pageSize) - 1),
        );
  return {
    page,
    rows: selected.slice(page * pageSize, (page + 1) * pageSize),
    total: selected.length,
    error: target && index < 0 ? "Die gewählte Frage ist in dieser Auswahl nicht vorhanden." : undefined,
    next: index < 0 && target ? undefined : selected[index + 1]?.key,
    findings: selected.reduce((n, r) => n + r.flags.length, 0),
    reports: selected.reduce((n, r) => n + r.count, 0),
  };
}
export function aggregate(
  rows: Row[],
  sets: SetSummary[],
  m: Manifest,
  time: string,
  warnings: string[],
  reportsAvailable: boolean,
  statsAvailable: boolean,
  orphan: number,
): Data {
  const recent = sets
    .flatMap((s) =>
      (m.sets[s.id]?.history || []).map((e) => ({ ...e, id: s.id, title: s.code + " · " + s.title })),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  const scheduled = sets.flatMap((s) => {
    const p = m.sets[s.id]?.pending;
    return p && p.end > time ? [{ id: s.id, title: s.title, start: p.start, end: p.end }] : [];
  });
  const count = (view: string) => rows.filter((r) => match(r, { view }, Date.parse(time))).length;
  return {
    time,
    sets,
    warnings,
    reportsAvailable,
    statsAvailable,
    orphan,
    recent,
    scheduled,
    total: rows.length,
    open: count("open"),
    urgent: count("urgent"),
    reported: count("reports"),
    pending: count("pending"),
    checked: count("checked"),
    backlog: count("backlog"),
    allTrue: count("allTrue"),
    allFalse: count("allFalse"),
    kprim: rows.filter((r) => r.type === "KPRIM").length,
    flags: rows.reduce((n, r) => n + r.flags.length, 0),
    reports: rows.reduce((n, r) => n + r.count, 0),
    years: Array.from(new Set(rows.map((r) => r.year)))
      .sort()
      .map((year) => {
        const group = rows.filter((r) => r.year === year);
        return {
          year,
          total: group.length,
          open: group.filter((r) => r.open).length,
          urgent: group.filter((r) => r.open && r.priority <= 2).length,
        };
      }),
  };
}
export function choices(rows: Row[]) {
  const choices: Record<string, string[]> = {};
  for (const k of facets) {
    const values = new Set<string>();
    for (const row of rows) {
      const val = row[k as keyof Row];
      if (Array.isArray(val)) for (const v of val) values.add(v);
      else if (val) values.add(String(val));
    }
    choices[k] = Array.from(values).sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  }
  return choices;
}
export function exportRows(rows: Row[]) {
  const cell = (x: unknown) => {
    let s = String(x ?? "");
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return (
    "\ufeff" +
    [
      [
        "Katalog",
        "Set",
        "Frage",
        "Jahr",
        "Bereich",
        "Vorlesung",
        "Priorität",
        "Befund",
        "Hinweise",
        "Meldungen",
        "Status",
        "Version",
        "Trefferquote",
        "n",
      ],
      ...rows.map((r) => [
        r.kind,
        r.id,
        r.q,
        r.year,
        r.scope,
        r.code,
        r.priority,
        r.reason,
        r.flags.map(qualityFlagLabel).join(", "),
        r.count,
        r.status,
        r.version,
        r.stats?.rate,
        r.stats?.n,
      ]),
    ]
      .map((line) => line.map(cell).join(";"))
      .join("\r\n")
  );
}
