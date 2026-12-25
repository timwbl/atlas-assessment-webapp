"use client";
import { useState } from "react";
import { type Data, type Filters, type ListResult } from "@/lib/editorial/model";
import { api, useRead, Status } from "./client";
import s from "./Desk.module.css";
type Total = {
  id: string;
  number: number;
  open: number;
  counts: Record<string, number>;
  goals: Record<string, string[]>;
};
export default function Coverage({
  filters,
  release,
  onField,
  onOpen,
}: {
  filters: Filters;
  release: boolean;
  onField: (id: string, goal?: string) => void;
  onOpen: (key: string) => void;
}) {
  const [dimension, group] = useState<"year" | "exam" | "scope" | "code">("scope");
  const [selected, pick] = useState(""),
    [error, fail] = useState("");
  const state = useRead<{ data: Data; totals: Total[] }>({
    op: "coverage",
    filters: { ...filters, view: "all" },
  });
  const rows = state.data?.totals || [],
    sets = new Map(state.data?.data.sets.map((x) => [x.id, x]));
  const item = rows.find((r) => r.id === selected) || rows[0],
    set = sets.get(item?.id);
  if (!set)
    return (
      <>
        <Status value={state} />
        {!state.pending && <p>Keine passende Serie.</p>}
      </>
    );
  const c = item.counts,
    goal = set.template;
  const target = goal === "J2 12/8" ? 12 : goal.startsWith("Klassisch") ? 15 : 0;
  const high = ["application", "mechanism", "transfer", "clinical_reasoning"].reduce(
    (n, k) => n + (c[k] || 0),
    0,
  );
  const bars: [string, number, string][] = [
    ["Typ A", c.A || 0, target ? String(target) : "individuell"],
    ["K-prim", c.KPRIM || 0, target ? String(20 - target) : "individuell"],
    ["Leicht", c.easy || 0, "1–2"],
    ["Mittel", c.medium || 0, "7–9"],
    ["Schwierig", c.hard || 0, "7–9"],
    ["Sehr schwierig", c.very_hard || 0, "2–4"],
    ["Abruf", c.recall || 0, "≤ 3"],
    ["Anwendung und Transfer", high, "≥ 13"],
  ];
  const totals = new Map<string, { all: number; open: number; sets: number }>();
  for (const row of rows) {
    const a = sets.get(row.id)!;
    const field =
      dimension === "year"
        ? a.year
        : dimension === "exam"
          ? a.year + " · " + a.exam
          : dimension === "scope"
            ? a.scope
            : a.scope + " · " + a.code;
    const summary = totals.get(field) || { all: 0, open: 0, sets: 0 };
    summary.all += row.number;
    summary.open += row.open;
    summary.sets++;
    totals.set(field, summary);
  }
  return (
    <div className={s.ruleGrid}>
      <section className={s.surface}>
        <h2>
          {release ? "Freigabereife" : "Abdeckung"} · {rows.length} Sets
        </h2>
        <p className={s.subtle}>
          {release ? "Hindernisse im vollständigen Set" : "Offene Fragen im gewählten Bereich"}
        </p>
        {!release && (
          <details className={s.block} open>
            <summary>Anteil mit offenen Aufgaben</summary>
            <select
              aria-label="Zusammenfassen nach"
              value={dimension}
              onChange={(e) => group(e.target.value as typeof dimension)}
            >
              <option value="year">Studienjahr</option>
              <option value="exam">Prüfung</option>
              <option value="scope">Block</option>
              <option value="code">Vorlesung</option>
            </select>
            <div className={s.scroll}>
              {[...totals]
                .sort(([a], [b]) => a.localeCompare(b, "de", { numeric: true }))
                .map(([name, v]) => (
                  <div className={s.bar} key={name}>
                    <span>
                      {name} · {v.sets} Sets
                    </span>
                    <strong>
                      {v.open} / {v.all} · {Math.round((100 * v.open) / v.all)} %
                    </strong>
                  </div>
                ))}
            </div>
          </details>
        )}
        <div className={s.scroll}>
          {rows.map((r) => {
            const a = sets.get(r.id)!;
            return (
              <button
                className={s.rule}
                aria-current={item.id === r.id ? "true" : undefined}
                key={r.id}
                onClick={() => pick(r.id)}
              >
                <span>
                  {a.year} · {a.exam} · {a.code}
                  <small>{a.title}</small>
                </span>
                <strong>
                  {release
                    ? a.blocked
                    : r.open + " / " + r.number + " · " + Math.round((r.open / r.number) * 100) + " %"}
                </strong>
              </button>
            );
          })}
        </div>
      </section>
      <section className={s.surface}>
        <h2>
          {set.code} · {set.title}
        </h2>
        <small>
          {set.scope} · {set.term} · {set.exam} · {set.kind}
        </small>
        {release ? (
          <>
            <p>
              {set.active ? "Ausgeliefert" : "Inaktiv"} · {set.version.slice(0, 8)} · {set.size} Fragen
            </p>
            <p>
              {set.pending ? "Entwurf offen" : "Kein Entwurf"} · {item.open} redaktionell offen
            </p>
            <p>
              {set.legacy && "Bestandsschutz. "}Bei Inhaltsänderungen werden alle {set.size} Fragen gemeinsam
              geprüft. {set.blocked} Hindernisse.
            </p>
            <button
              className={s.primary}
              onClick={() =>
                void api<ListResult>({ op: "list", filters: { view: "all", id: set.id } })
                  .then((r) => onOpen(r.rows[0].key))
                  .catch((e) => fail(e.message))
              }
            >
              Freigabe simulieren
            </button>
            {error && <p>{error}</p>}
          </>
        ) : (
          <>
            <h3>{goal} · Ist und Ziel</h3>
            {item.number !== set.size && (
              <p>
                Teilmenge · {item.number} von {set.size}. Die Zielwerte beziehen sich auf das ganze Set.
              </p>
            )}
            {bars.map(([name, n, t]) => (
              <div className={s.bar} key={name}>
                <span>{name}</span>
                <span className={s.track}>
                  <i style={{ width: (n / item.number) * 100 + "%" }} />
                </span>
                <b>{n}</b>
                <small>{set.size === 20 && goal !== "Sonderserie" ? "Ziel " + t : "von " + item.number}</small>
              </div>
            ))}
            <h3>Lernziele</h3>
            {[...new Set([...set.goals.map((g) => g.text), ...Object.keys(item.goals)])].map((g) => {
              const list = item.goals[g] || [],
                kind = !list.length
                  ? "Fehlt"
                  : list.every((v) => v === "recall")
                    ? "Nur Abruf"
                    : new Set(list).size > 1
                      ? "Mehrere Denkaufgaben"
                      : "Eine Denkleistung";
              return (
                <button key={g} className={s.rule} onClick={() => onField(set.id, list.length ? g : undefined)}>
                  <span>
                    {g}
                    <small>{kind}</small>
                  </span>
                  <b>{list.length}</b>
                </button>
              );
            })}
          </>
        )}
        <button className={s.link} onClick={() => onField(set.id)}>
          Alle Fragen öffnen
        </button>
      </section>
    </div>
  );
}
