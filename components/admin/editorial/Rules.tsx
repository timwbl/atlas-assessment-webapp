"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Undo2 } from "lucide-react";
import {
  type Detail,
  type Entry,
  type Rules as MapRules,
  type Settings,
  settingInfo,
  scopes,
  effective,
  defaults,
} from "@/lib/editorial/model";

import { memory, remember, api, Status, useRead, number, stamp } from "./client";
import s from "./Desk.module.css";
type Result = {
  locked: Record<string, (keyof Settings)[]>;
  rules: MapRules;
  ruleRevision: number;
  log: Entry[];
  values: Record<string, ReturnType<typeof effective>>;
  enabled: boolean;
  options: string[][];
};
type Impact = {
  count: number;
  sets: number;
  examples: { key: string; title: string; before: unknown; after: unknown }[];
  exceptions: number;
  skipped: string[];
  token: string;
};
const format = (v: unknown) =>
  v === true
    ? "Ja"
    : v === false
      ? "Nein"
      : v === "standard"
        ? "Standard"
        : v === "training"
          ? "Training"
          : v === "exam"
            ? "Prüfung"
            : v === 0
              ? "Ganze Serie"
              : String(v ?? "–");
export default function Rules({ detail }: { detail?: Detail }) {
  const state = useRead<Result>({ op: "rules" }),
    result = state.data;
  const [query, search] = useState(""),
    [scope, setScope] = useState(detail ? "set/" + detail.row.id : "global"),
    [field, focus] = useState<keyof Settings>(() => memory("rule", "shuffle") as keyof Settings);
  const [value, edit] = useState<unknown>(null),
    [info, preview] = useState<Impact>(),
    [message, say] = useState(""),
    [reason, explain] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => remember("rule", "shuffle"), []);
  const candidates = detail ? scopes(detail.assessment, detail.row.q) : result?.options || [];
  const a = detail?.assessment;
  const visible = (Object.keys(settingInfo) as (keyof Settings)[]).filter((k) =>
    settingInfo[k].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  const current =
    scope.startsWith("question/") && a && result
      ? effective(result.rules, a, detail?.row.q)
      : result?.values[scope] || { values: defaults, origins: {} as Record<string, string> };
  const [label, description, range] = settingInfo[field];
  const change = (v: unknown) => {
    edit(v);
    preview(undefined);
    say("");
  };
  const locked =
    result?.locked[scope.startsWith("question/") ? "set/" + detail?.row.id : scope]?.includes(field);
  const disabled =
    scope.startsWith("question/") && !["profile", "shuffle", "minCases", "threshold", "weight"].includes(field);
  useEffect(() => {
    if (result) {
      edit(result.rules[scope]?.[field] ?? null);
      preview(undefined);
    }
  }, [result, field, scope]);
  async function act(save = false, v = value) {
    wait(true);
    say("");
    try {
      const data = await api<Impact>({
        op: save ? "ruleSave" : "rulePreview",
        scope,
        field,
        value: v,
        stamp: save ? info?.token : undefined,
        reason,
        revision: result?.ruleRevision,
      });
      if (save) {
        state.refresh();
        say("Gespeichert · gilt ab der nächsten Runde");
        explain("");
        preview(undefined);
      } else preview(data);
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className={s.root}>
      <div className={s.bar}>
        <h2>{detail ? "Frageneinstellungen" : "Geltungsbereich und Vererbung"}</h2>
        <small>Global → Studienjahr → Fachsemester → Block oder Serie → Set → Frage</small>
      </div>
      <Status value={state} />
      {result && (
        <>
          <div className={s.line}>
            <input
              type="search"
              aria-label="Einstellungen suchen"
              value={query}
              placeholder="Einstellung suchen"
              onChange={(e) => {
                search(e.target.value);
                const first = Object.keys(settingInfo).find((k) =>
                  settingInfo[k as keyof Settings]
                    .join(" ")
                    .toLowerCase()
                    .includes(e.target.value.toLowerCase()),
                );
                if (first) focus(first as keyof Settings);
              }}
            />
            <select
              aria-label="Geltungsbereich"
              className={s.scope}
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                say("");
              }}
            >
              {candidates.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className={s.ruleGrid}>
            <section className={s.surface}>
              {visible.map((k) => (
                <button
                  key={k}
                  aria-current={field === k ? "true" : undefined}
                  className={s.rule}
                  onClick={() => {
                    focus(k);
                    say("");
                  }}
                >
                  <span>{settingInfo[k][0]}</span>
                  <small>{format(current.values[k])}</small>
                </button>
              ))}
              {!visible.length && <p>Keine Einstellung gefunden.</p>}
            </section>
            <section className={s.surface}>
              <h2>{label}</h2>
              <p>{description}</p>
              <div className={s.line}>
                <strong>Wirksam · {format(current.values[field])}</strong>
                <small>
                  {current.origins[field] || "ATLAS-Standard"} · {candidates.find(([k]) => k === scope)?.[1]}
                </small>
              </div>
              {!result.enabled ? (
                <p>Nur Lesezugriff. Der private Redaktionsspeicher ist nicht eingerichtet.</p>
              ) : locked ? (
                <p>
                  Nur Lesezugriff. Für Originalkataloge bleibt die vorgegebene Serie erhalten.
                  Verteilungsvorlagen gelten ausschliesslich für Übungen mit 20 Fragen.
                </p>
              ) : disabled ? (
                <p>
                  Diese Einstellung gilt für die ganze Serie. Wähle das Set oder einen übergeordneten Bereich.
                </p>
              ) : (
                <>
                  <div className={s.line}>
                    <label>
                      Neuer Wert{" "}
                      {range && typeof range[0] === "string" ? (
                        <select
                          aria-label="Neuer Wert"
                          value={
                            field === "shuffle"
                              ? (value ?? current.values[field])
                                ? "ja"
                                : "nein"
                              : String(value ?? current.values[field])
                          }
                          onChange={(e) =>
                            change(field === "shuffle" ? e.target.value === "ja" : e.target.value)
                          }
                        >
                          {range.map((k) => (
                            <option key={k} value={k}>
                              {format(k)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          aria-label="Neuer Wert"
                          type="number"
                          min={range?.[0]}
                          max={range?.[1]}
                          value={Number(value ?? current.values[field])}
                          onChange={(e) => change(Number(e.target.value))}
                        />
                      )}
                    </label>
                    <button className={s.soft} disabled={busy || value === null} onClick={() => void act()}>
                      Auswirkung prüfen
                    </button>
                  </div>
                  <button
                    className={s.link}
                    disabled={result.rules[scope]?.[field] === undefined || busy}
                    onClick={() => {
                      change(null);
                      void act(false, null);
                    }}
                  >
                    <Undo2 size={15} /> Auf geerbten Wert zurücksetzen
                  </button>
                  {info && (
                    <div className={s.form}>
                      <h3>
                        {value === null ? "Zurücksetzen" : "Auswirkung"} · {number(info.count)} Fragen in{" "}
                        {number(info.sets)} Sets
                      </h3>
                      <p>
                        {info.exceptions === 1
                          ? "Eine Ausnahme bleibt erhalten."
                          : number(info.exceptions) + " Ausnahmen bleiben erhalten."}
                      </p>
                      {info.examples.map((x) => (
                        <div className={s.example} key={x.key}>
                          <span>{x.title}</span>
                          <b>{format(x.before)}</b>
                          <ArrowRight size={14} />
                          <b>{format(x.after)}</b>
                        </div>
                      ))}
                      {info.skipped.length > 0 && (
                        <details>
                          <summary>Ausnahmen ansehen</summary>
                          {info.skipped.map((v, i) => (
                            <p key={i}>{v}</p>
                          ))}
                        </details>
                      )}
                      <input
                        aria-label="Änderungsgrund"
                        placeholder="Änderungsgrund"
                        value={reason}
                        onChange={(e) => explain(e.target.value)}
                      />
                      <button
                        className={s.primary}
                        disabled={
                          busy ||
                          !reason.trim() ||
                          (info.count === 0 && value !== null && result.rules[scope]?.[field] === value)
                        }
                        onClick={() => void act(true)}
                      >
                        {value === null ? "Zurücksetzen bestätigen" : "Änderung bestätigen"}
                      </button>
                    </div>
                  )}
                </>
              )}
              {message && <p role="status">{message}</p>}
            </section>
          </div>
          <details className={s.surface}>
            <summary>Verlauf und feste Vorgaben</summary>
            <p>
              Die persönliche Altfragen-Freigabe, die K-prim-Wertung, Readiness und der Lösungsschutz im
              Prüfungsmodus sind verbindlich. Die Auswahl aktiver Runden bleibt erhalten.
            </p>
            {result.log.map((e, i) => (
              <p key={i}>
                {stamp(e.at)} · {e.actor} · {e.q} · {settingInfo[e.action as keyof Settings]?.[0]} ·{" "}
                {e.changes.join(" · ")} · {e.reason}
              </p>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
