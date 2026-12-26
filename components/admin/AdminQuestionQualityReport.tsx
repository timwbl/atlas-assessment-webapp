"use client";
import { Pending } from "@/components/ui/Pending";
import { useEffect, useState, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  RotateCw,
  SlidersHorizontal,
  Columns3,
  ArrowUpDown,
  Bookmark,
} from "lucide-react";
import { bloomLabel, difficultyLabel, qualityFlagLabel, type QuestionQualityFlag } from "@/lib/questionQuality";
import { labels, pageSize, type Filters, type ListResult, type Row } from "@/lib/editorial/model";
import {
  api,
  age,
  memory,
  remember,
  number,
  stamp,
  saveFile,
  canLeave,
  Warnings,
  go,
  Status,
  useRead,
} from "./editorial/client";
import s from "./editorial/Desk.module.css";
const Case = dynamic(() => import("./editorial/Case"));
const Coverage = dynamic(() => import("./editorial/Coverage"));
const Rules = dynamic(() => import("./editorial/Rules"));
const Legacy = dynamic(() => import("./editorial/Legacy"));
const views = {
  open: "Offene Aufgaben",
  all: "Alle Fragen",
  urgent: "Dringend prüfen",
  reports: "Offene Meldungen",
  solution: "Lösung gemeldet",
  checked: "Geprüft mit offenen Hinweisen",
  j2: "J2 · MC1",
  signal: "Seit letzter Änderung auffällig",
  pending: "Offene Freigaben",
  ready: "Bereit zur Freigabe",
  backlog: "Historische Nachpflege",
  paused: "Pausiert oder archiviert",
  allTrue: "K-prim · alle richtig",
  allFalse: "K-prim · alle falsch",
};
const fields: Record<string, string> = {
  year: "Studienjahr",
  scope: "Block",
  exam: "Prüfung",
  kind: "Katalogart",
  term: "Fachsemester",
  subject: "Fach",
  code: "Vorlesung",
  id: "Set",
  type: "Typ",
  objectives: "Lernziel",
  concepts: "Konzept",
  difficulty: "Schwierigkeit",
  bloom: "Denkleistung",
  flags: "Befund",
  reasons: "Meldungsgrund",
  status: "Status",
  age: "Alter",
  source: "Quelle",
  version: "Version",
  owner: "Verantwortlich",
};
const columns: Record<string, string> = {
  priority: "Prio",
  code: "Vorlesung",
  stem: "Frage",
  type: "Typ",
  reason: "Anlass",
  count: "Meldungen",
  stats: "Erstversuch",
  status: "Status",
  source: "Quelle",
  version: "Version",
  owner: "Zuständig",
  modified: "Geändert",
  ready: "Freigabe",
};
const tabs = ["Liste", "Prüfen", "Analyse", "Abdeckung", "Freigabe"];
type State = { filters: Filters; page: number; target: string; tab: string; scroll?: number; focus?: string };
type Batch = {
  stamp: string;
  changes: { key: string; code: string; index: number; before: string; after: string }[];
};
export function AdminQuestionQualityReport({ view }: { view: string }) {
  const storage = "state:" + view;
  const initial = {
    filters: { view: view === "reports" ? "reports" : view === "quality" ? "open" : "all", area: view },
    page: 0,
    target: "",
    tab: "Liste",
  };
  const [state, set] = useState<State>(() => memory(storage, initial)),
    { filters: f, page, target, tab } = state;
  const [query, search] = useState(f.search || "");
  const [result, show] = useState<ListResult>(),
    [pending, wait] = useState(true),
    [error, fail] = useState(""),
    [revision, bump] = useState(0);
  const [more, expand] = useState(false),
    [prefs, configure] = useState(false),
    [legacy, imported] = useState(false);
  const [visible, choose] = useState<string[]>(() => memory("columns", Object.keys(columns).slice(0, 8), true));
  const [pinned, pin] = useState<Record<string, Filters>>(() => memory("saved", {}, true));
  const [checked, check] = useState<string[]>([]),
    [action, select] = useState("mark"),
    [reason, explain] = useState(""),
    [batch, preview] = useState<Batch>(),
    [message, tell] = useState("");
  const prior = useRef<ListResult | undefined>(undefined);
  const scroll = useRef<HTMLDivElement>(null),
    fresh = useRef(false),
    restore = useRef(true);
  const key = JSON.stringify(f);
  const update = useCallback((part: Partial<State>) => {
    set((old) => ({ ...old, ...part }));
  }, []);
  function refresh() {
    fresh.current = true;
    bump((n) => n + 1);
  }
  useEffect(() => {
    const reset = () => {
      const next = memory<State>(storage, initial);
      search(next.filters.search || "");
      set(next);
      bump((n) => n + 1);
    };
    window.addEventListener("atlas:desk-open", reset);
    return () => window.removeEventListener("atlas:desk-open", reset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storage]);
  useEffect(() => {
    remember(storage, state);
  }, [state, storage]);
  useEffect(() => {
    if (query === (f.search || "")) return;
    const id = setTimeout(() => {
      if (canLeave()) {
        update({ filters: { ...f, search: query }, page: 0, target: "", scroll: 0 });
        check([]);
      } else search(f.search || "");
    }, 32);
    return () => clearTimeout(id);
  }, [query, f, update]);
  useEffect(() => {
    const control = new AbortController(),
      filters = JSON.parse(key);
    wait(true);
    fail("");
    void api<ListResult>(
      { op: "list", filters, page, target, knownTime: prior.current?.data.time, refresh: fresh.current },
      control.signal,
    )
      .then((value) => {
        if (control.signal.aborted) return;
        if (!value.data && prior.current) {
          value.data = prior.current.data;
          value.facets = prior.current.facets;
        }
        if (!value.data || !value.facets || !Array.isArray(value.rows))
          throw Error("Antwort unvollständig. Bitte erneut laden.");
        prior.current = value;
        fresh.current = false;
        show(value);
        wait(false);
        if (value.error) {
          fail(value.error);
          if (target) show({ ...value, rows: [] });
        } else if (page !== value.page) update({ page: value.page });
        requestAnimationFrame(() => {
          const container = scroll.current;
          if (!container) return;
          if (restore.current) {
            container.scrollTop = state.scroll || 0;
            restore.current = false;
          }
          const row = container.querySelector<HTMLElement>('[aria-selected="true"]');
          if (
            row &&
            (row.offsetTop < container.scrollTop ||
              row.offsetTop + row.clientHeight > container.scrollTop + container.clientHeight)
          )
            row.scrollIntoView({ block: "nearest" });
          if (!target && state.focus)
            Array.from(container.querySelectorAll<HTMLElement>("[data-case]"))
              .find((x) => x.dataset.case === state.focus)
              ?.focus({ preventScroll: true });
        });
      })
      .catch((e) => {
        if (!control.signal.aborted) {
          wait(false);
          fail(e.message);
          show(undefined);
        }
      });
    return () => control.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, page, target, revision]);
  function change(filters: Filters) {
    if (!canLeave()) return;
    if (scroll.current) scroll.current.scrollTop = 0;
    search(filters.search || "");
    update({ filters, page: 0, target: "", scroll: 0, focus: "" });
    check([]);
    preview(undefined);
  }
  const setField = (k: string, v: string) => change({ ...f, [k]: v });
  function open(k: string, t = tab === "Analyse" ? "Analyse" : "Prüfen") {
    if (!canLeave()) return;
    if (!target && k && window.history.state?.atlasDesk !== view)
      window.history.pushState({ ...window.history.state, atlasDesk: view }, "", location.href);
    if (!k && window.history.state?.atlasDesk === view) {
      window.history.back();
      return;
    }
    update({ target: k, tab: t, focus: k || target, scroll: scroll.current?.scrollTop || state.scroll || 0 });
  }
  useEffect(() => {
    const back = () => {
      if (target && window.location.hash === "#" + view && window.history.state?.atlasDesk !== view) {
        if (canLeave()) update({ target: "", tab: "Liste", focus: target });
        else window.history.forward();
      }
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [target, update, view]);
  function turn(p: number) {
    if (canLeave()) {
      update({ page: p, target: "", scroll: 0, focus: "", tab: tab === "Prüfen" ? "Liste" : tab });
      if (scroll.current) scroll.current.scrollTop = 0;
    }
  }
  function sort(k: string) {
    change({ ...f, sort: k, desc: f.sort === k && f.desc !== "yes" ? "yes" : "" });
  }
  async function task(fn: () => Promise<void>) {
    try {
      fail("");
      await fn();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const data = result?.data,
    rows = result?.rows || [],
    pages = Math.max(1, Math.ceil((result?.total || 0) / pageSize)),
    active = rows.find((r) => r.key === target);
  const extra = useRead<{ time: string; facets: Record<string, string[]> }>(
    more && data ? { op: "facets", knownTime: data.time } : null,
  );
  const options = (k: string) =>
    k === "age" ? ["1", "3", "7", "14", "30"] : result?.facets[k] || extra.data?.facets[k] || [];
  function field(k: string) {
    const caption = (v: string) =>
      k === "age"
        ? "Seit ≥ " + v + " Tagen"
        : k === "flags"
          ? qualityFlagLabel(v as QuestionQualityFlag)
          : k === "status"
            ? labels[v]
            : k === "difficulty"
              ? difficultyLabel(v as Row["difficulty"] & "easy")
              : k === "bloom"
                ? bloomLabel(v as "recall")
                : k === "version"
                  ? v.slice(0, 9)
                  : k === "id"
                    ? data?.sets.find((x) => x.id === v)?.code +
                      " · " +
                      data?.sets.find((x) => x.id === v)?.title
                    : v;
    return (
      <select key={k} aria-label={fields[k]} value={f[k] || ""} onChange={(e) => setField(k, e.target.value)}>
        <option value="">{fields[k]}</option>
        {(more || ["year", "scope", "exam", "kind"].includes(k) ? options(k) : []).map((v) => (
          <option value={v} key={v}>
            {caption(v)}
          </option>
        ))}
      </select>
    );
  }
  function selectTab(next: string) {
    if (!canLeave()) return;
    if (next === "Prüfen" || next === "Analyse") {
      update({ tab: next, target: target || rows[0]?.key || "" });
    } else update({ tab: next, target: "", focus: target || state.focus });
  }
  const next = () => {
    const k = result?.next;
    update({ target: k || "", focus: k, tab: k ? "Prüfen" : "Liste" });
    refresh();
  };
  const selected = new Set(checked);
  const total = result?.total || 0;
  function toggle(k: string, on: boolean) {
    check(on ? [...new Set([...checked, k])] : checked.filter((v) => v !== k));
    preview(undefined);
  }
  const cols = visible.filter((k) => !target || ["priority", "code", "stem", "reason"].includes(k));
  const saved = (name: string, remove = false) => {
    const updated = { ...pinned };
    if (remove) delete updated[name];
    else updated[name] = { ...f, search: "" };
    pin(updated);
    remember("saved", updated, true);
  };
  return (
    <div className={s.root}>
      <div className={s.bar}>
        <nav className={s.tabs} aria-label="Fragenbereiche">
          {tabs.map((t) => (
            <button key={t} aria-current={t === tab ? "page" : undefined} onClick={() => selectTab(t)}>
              {t === "Liste" ? "Arbeitsliste" : t}
            </button>
          ))}
        </nav>
        <div className={s.line}>
          <button
            className={s.link}
            onClick={() => {
              if (canLeave()) {
                refresh();
                window.dispatchEvent(new Event("atlas:desk-reload"));
              }
            }}
          >
            <RotateCw size={15} /> Neu analysieren
          </button>
          <button
            disabled={pending || !result}
            className={s.link}
            onClick={() =>
              void task(async () => {
                const r = await api<{ csv: string; total: number }>({
                  op: "export",
                  filters: f,
                  stamp: result?.selection,
                });
                if (r.total !== total) throw Error("Bestand geändert. Zuerst aktualisieren.");
                saveFile(r.csv, "ATLAS-Auswahl.csv");
              })
            }
          >
            <Download size={15} /> Export
          </button>
        </div>
      </div>
      <Warnings items={data?.warnings} />
      <div className={s.filters}>
        <input
          type="search"
          placeholder="Frage, Code oder Konzept"
          aria-label="Fragen durchsuchen"
          autoComplete="off"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Ansicht"
          value={f.view || "open"}
          onChange={(e) => setField("view", e.target.value)}
        >
          {Object.entries(views).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
        {["year", "scope", "exam", "kind"].map(field)}
        <button aria-expanded={more} className={s.soft} onClick={() => expand(!more)}>
          <SlidersHorizontal size={15} /> Weitere Filter
        </button>
      </div>
      {more && <Status value={extra} />}
      {more && (
        <div className={s.more}>
          {Object.keys(fields).slice(4).map(field)}
          <button onClick={() => change(initial.filters)} className={s.link}>
            Zurücksetzen
          </button>
        </div>
      )}
      {Object.entries(f).filter(([k, v]) => v && fields[k] && !["year", "scope", "exam", "kind"].includes(k))
        .length > 0 && (
        <div className={s.line}>
          {Object.entries(f).map(([k, v]) =>
            v && fields[k] && !["year", "scope", "exam", "kind"].includes(k) ? (
              <button key={k} className={s.link} onClick={() => setField(k, "")}>
                {fields[k]} · {v.slice(0, 46)} ×
              </button>
            ) : null,
          )}
        </div>
      )}
      <div className={s.bar}>
        <div className={s.line} aria-live="polite">
          <strong>{result ? number(total) : "–"} Fragen</strong>
          <small>
            {data?.reportsAvailable ? number(result?.reports) : "–"} Meldungen · {number(result?.findings)}{" "}
            Hinweise
          </small>
          {pending && <Pending label="Fragen prüfen" withinStatus/>}
        </div>
        <div className={s.line}>
          <button className={s.link} onClick={() => configure(!prefs)}>
            <Columns3 size={15} /> Spalten & Ansichten
          </button>
          <button
            className={s.link}
            onClick={() => {
              const name = prompt("Ansicht speichern (ohne Suchtext)");
              if (name?.trim()) saved(name.trim());
            }}
          >
            <Bookmark size={15} /> Speichern
          </button>
        </div>
      </div>
      {prefs && (
        <section className={s.surface}>
          <div className={s.line}>
            {Object.keys(columns).map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  disabled={k === "stem"}
                  checked={visible.includes(k)}
                  onChange={(e) => {
                    const v = Object.keys(columns).filter((c) =>
                      c === k ? e.target.checked : visible.includes(c),
                    );
                    choose(v);
                    remember("columns", v, true);
                  }}
                />{" "}
                {columns[k]}
              </label>
            ))}
          </div>
          <div className={s.line}>
            {Object.entries(pinned).map(([name, filters]) => (
              <span key={name}>
                <button className={s.link} onClick={() => change(filters)}>
                  {name}
                </button>{" "}
                <button aria-label={"Entfernen " + name} onClick={() => saved(name, true)}>
                  ×
                </button>
              </span>
            ))}
            <button className={s.link} onClick={() => imported(!legacy)}>
              Lokale Reviews übernehmen
            </button>
            <button className={s.link} onClick={() => go("import")}>
              Set-Editor & Import
            </button>
            {data && (
              <small>
                Gesamt · {number(data.total)} Fragen · {number(data.kprim)} K-prim · {number(data.allTrue)} alle
                richtig · {number(data.allFalse)} alle falsch · {stamp(data.time)}
              </small>
            )}
          </div>
        </section>
      )}
      {legacy && <Legacy refresh={refresh} />}
      {error && (
        <div className={s.warning} role="alert">
          {error} <button onClick={refresh}>Wiederholen</button>{" "}
          {target && <button onClick={() => open("", "Liste")}>Zur Auswahl</button>}
        </div>
      )}
      {message && (
        <button className={s.info} onClick={() => tell("")}>
          {message} · Schliessen
        </button>
      )}
      {!!checked.length && (
        <div className={s.surface}>
          <div className={s.line}>
            <b>{number(checked.length)} ausgewählt</b>
            <button
              className={s.link}
              onClick={() =>
                void task(async () => {
                  check((await api<ListResult>({ op: "list", filters: f, all: true })).matched);
                  preview(undefined);
                })
              }
            >
              Alle {number(total)} auswählen
            </button>
            <button className={s.link} onClick={() => check([])}>
              Aufheben
            </button>
            <select
              value={action}
              aria-label="Stapelaktion"
              onChange={(e) => {
                select(e.target.value);
                preview(undefined);
              }}
            >
              {["mark", "refer", "reopen"].map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
            <input
              placeholder="Begründung"
              value={reason}
              onChange={(e) => {
                explain(e.target.value);
                preview(undefined);
              }}
            />
            <button
              className={s.soft}
              onClick={() =>
                void task(async () => preview(await api<Batch>({ op: "batch", action, keys: checked, reason })))
              }
            >
              Vorschau
            </button>
          </div>
          {batch && (
            <>
              <div className={s.batch}>
                {batch.changes.map((x) => (
                  <p key={x.key}>
                    {x.code} · Nr. {x.index + 1} · {labels[x.before]} → {labels[x.after]}
                  </p>
                ))}
              </div>
              <button
                className={s.primary}
                onClick={() =>
                  void task(async () => {
                    const r = await api<{ saved: string[] }>({
                      op: "batch",
                      action,
                      keys: checked,
                      reason,
                      stamp: batch.stamp,
                    });
                    tell(
                      r.saved.length +
                        " Entscheidungen gespeichert · " +
                        batch.changes.filter((x) => !r.saved.includes(x.key)).length +
                        " fehlgeschlagen",
                    );
                    check([]);
                    preview(undefined);
                    refresh();
                  })
                }
              >
                {checked.length} Entscheidungen bestätigen
              </button>
            </>
          )}
        </div>
      )}
      {(tab === "Abdeckung" || tab === "Freigabe") && !target ? (
        <Coverage
          filters={f}
          release={tab === "Freigabe"}
          onField={(id, goal) => {
            change({ id, objectives: goal || "", view: "all" });
            update({ tab: "Liste" });
          }}
          onOpen={(k) => {
            const [, id] = JSON.parse(k);
            change({ view: "all", id });
            open(k, "Freigabe");
          }}
        />
      ) : (
        <div className={target ? s.split : s.single}>
          <section className={s.list}>
            <div
              ref={scroll}
              className={s.table}
              onScroll={(e) => {
                const node = e.currentTarget;
                remember(storage, { ...state, scroll: node.scrollTop });
              }}
            >
              <table>
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Diese Seite auswählen"
                        checked={!!rows.length && rows.every((r) => selected.has(r.key))}
                        onChange={(e) => {
                          check(
                            e.target.checked
                              ? [...new Set([...checked, ...rows.map((r) => r.key)])]
                              : checked.filter((x) => !rows.some((r) => r.key === x)),
                          );
                          preview(undefined);
                        }}
                      />
                    </th>
                    {cols.map((k) => (
                      <th key={k}>
                        <button onClick={() => sort(k)}>
                          {columns[k]}
                          {f.sort === k ? <ArrowUpDown size={12} /> : null}
                        </button>
                      </th>
                    ))}
                    <th>Aktion</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} aria-selected={target === r.key}>
                      <td>
                        <input
                          aria-label={"Auswählen " + r.code + " Nr. " + (r.index + 1)}
                          type="checkbox"
                          checked={selected.has(r.key)}
                          onChange={(e) => toggle(r.key, e.target.checked)}
                        />
                      </td>
                      {cols.map((k) => (
                        <td key={k} data-col={k}>
                          {k === "priority" ? (
                            <b data-rank={r.priority}>P{r.priority}</b>
                          ) : k === "code" ? (
                            <span>
                              {r.year} · {r.code}
                              <small>
                                Nr. {r.index + 1} ·{" "}
                                {r.block ? "Block " + r.block.replace(/^.*block/, "") : r.exam}
                              </small>
                            </span>
                          ) : k === "stem" ? (
                            <button className={s.stem} data-case={r.key} onClick={() => open(r.key)}>
                              {r.stem}
                            </button>
                          ) : k === "reason" ? (
                            <span>
                              {r.reason}
                              <small>{r.first ? age(r.first) : ""}</small>
                            </span>
                          ) : k === "type" ? (
                            r.type === "A" ? (
                              "A"
                            ) : (
                              "K-prim"
                            )
                          ) : k === "stats" ? (
                            r.stats ? (
                              Math.round(r.stats.rate) + " % · " + r.stats.n
                            ) : (
                              "–"
                            )
                          ) : k === "status" ? (
                            r.pending ? (
                              "Entwurf"
                            ) : r.paused ? (
                              "Pausiert"
                            ) : (
                              labels[r.status]
                            )
                          ) : k === "version" ? (
                            r.version.slice(0, 8)
                          ) : k === "ready" ? (
                            r.ready ? (
                              "Bereit"
                            ) : r.backlog ? (
                              "Nachpflege"
                            ) : (
                              "–"
                            )
                          ) : k === "modified" ? (
                            stamp(r.modified)
                          ) : k === "count" && !data?.reportsAvailable ? (
                            "–"
                          ) : (
                            String(r[k as keyof Row] ?? "–")
                          )}
                        </td>
                      ))}
                      <td>
                        <button
                          className={s.link}
                          onClick={() => open(r.key, r.pending ? "Freigabe" : "Prüfen")}
                        >
                          {r.pending ? "Entwurf" : "Prüfen"} <ChevronRight size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && !pending && (
                <p className={s.empty}>
                  Keine passenden Fragen.{" "}
                  <button className={s.link} onClick={() => change({ view: "all" })}>
                    Alle anzeigen
                  </button>
                </p>
              )}
            </div>
            <div className={s.pages}>
              <button aria-label="Erste Seite" disabled={!page} onClick={() => turn(0)}>
                <ChevronsLeft />
              </button>
              <button aria-label="Vorherige Seite" disabled={!page} onClick={() => turn(page - 1)}>
                <ChevronLeft />
              </button>
              <span>
                Seite{" "}
                <input
                  aria-label="Seite"
                  type="number"
                  min={1}
                  max={pages}
                  key={page}
                  defaultValue={page + 1}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => turn(Math.min(pages, Math.max(1, Number(e.target.value))) - 1)}
                />{" "}
                von {number(pages)}
              </span>
              <button aria-label="Nächste Seite" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}>
                <ChevronRight />
              </button>
              <button aria-label="Letzte Seite" disabled={page + 1 >= pages} onClick={() => turn(pages - 1)}>
                <ChevronsRight />
              </button>
            </div>
          </section>
          {target && (
            <Case
              key={target}
              caseKey={target}
              tab={tab}
              close={() => open("", "Liste")}
              next={next}
              refresh={refresh}
              onTarget={(key) => open(key, "Prüfen")}
              row={active}
            />
          )}
        </div>
      )}
      {tab === "Freigabe" && !target && <Rules />}
    </div>
  );
}
