"use client";
import { Pending } from "@/components/ui/Pending";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronDown, Shuffle, X } from "lucide-react";
import { QuestionEditor } from "@/components/QuestionEditor";
import { QuestionRenderer } from "@/components/QuestionRenderer";
import { QuestionExplanationPanel } from "@/components/QuestionExplanationPanel";
import { isEkpPractice } from "@/lib/ekpAltfragen";
import { QuestionImages } from "@/components/QuestionImages";
import { analyzeAssessmentQuality, qualityFlagLabel } from "@/lib/questionQuality";
import { createSessionQuestions } from "@/lib/sessionQuestions";
import { correctAnswerLabel, evaluateQuestion, isAnswered } from "@/lib/score";
import { assessmentSubjectsForBlock } from "@/lib/assessmentCatalog";
import {
  blockChoices,
  type Detail,
  type Evidence,
  type Row,
  labels,
  effective,
  changedFields,
} from "@/lib/editorial/model";
import { checkSet, mc1ImportEvidence } from "@/lib/editorial/validation";
import { validateAssessment } from "@/lib/assessmentValidator";
import { clearEkpSelfTest } from "@/lib/assessmentClient";
import { ensureSession } from "@/lib/supabaseClient";
import type { Assessment, AssessmentQuestion, UserAnswer } from "@/lib/types";
import { api, stamp, saveFile, canLeave } from "./client";
import Rules from "./Rules";
import Analysis from "./Analysis";
import s from "./Desk.module.css";

type Props = {
  caseKey: string;
  row?: Row;
  tab: string;
  close: () => void;
  next: () => void;
  refresh: () => void;
  onTarget: (key: string) => void;
};
const empty: Evidence = { source: "", anki: "", comparison: "", date: "" };
const fields: Record<string, string> = {
  stem: "Frage",
  type: "Typ",
  options: "Antworten und Schlüssel",
  explanation: "Erklärung",
  structuredExplanation: "Lösungsweg und Quellen",
  tags: "Tags",
  difficultyLevel: "Schwierigkeit",
  reviewStatus: "Prüfstatus",
  learningObjectiveId: "Lernziel",
  images: "Abbildungen",
  concepts: "Konzepte",
  trap: "Falle",
  bloomLevel: "Denkleistung",
  questionGoal: "Frageziel",
};
import { zurich } from "@/lib/editorial/time";
import { Comments } from "./Operations";
function Preview({
  a,
  q,
  original = false,
  highlighted,
}: {
  highlighted?: string[];
  a: Assessment;
  q: AssessmentQuestion;
  original?: boolean;
}) {
  const [mode, choose] = useState(a.quiz?.mode || "training"),
    [iteration, shuffle] = useState(0),
    [answer, change] = useState<UserAnswer>({}),
    [revealed, reveal] = useState(false);
  const item = useMemo(
    () =>
      original && !iteration
        ? q
        : createSessionQuestions([{ ...q, shuffleOptions: iteration ? true : q.shuffleOptions }])[0],
    [iteration, original, q],
  );
  function reset() {
    reveal(false);
    change({});
  }
  return (
    <div className={s.quiz} data-ekp-chart={isEkpPractice(a.id) || undefined}>
      <div className={s.bar}>
        <small>{original ? "Originalreihenfolge" : "Lernvorschau · ohne Speicherung"}</small>
        {!original && (
          <div className={s.line}>
            <select
              aria-label="Vorschaumodus"
              value={mode}
              onChange={(e) => {
                choose(e.target.value);
                reset();
              }}
            >
              <option value="training">Training</option>
              <option value="exam">Prüfung</option>
            </select>
            <button
              className={s.link}
              onClick={() => {
                reset();
                shuffle((n) => n + 1);
              }}
            >
              <Shuffle size={15} /> Neu mischen
            </button>
          </div>
        )}
      </div>
      <h3>{item.stem}</h3>
      <QuestionImages images={item.images} />
      <QuestionRenderer
        highlighted={highlighted}
        question={item}
        answer={answer}
        revealed={revealed}
        onChange={change}
      />
      <button className={s.soft} onClick={() => reveal(!revealed)}>
        {revealed
          ? "Lösung verdecken"
          : mode === "exam" || a.quiz?.feedback === "Abgabe"
            ? "Abgeben"
            : "Lösung zeigen"}
      </button>
      {revealed && (
        <>
          <strong>{correctAnswerLabel(item)}</strong>
          <small>
            {isAnswered(item, answer) ? evaluateQuestion(item, answer).points + " / 1 Punkt" : "Offene Antwort"}
          </small>
          <QuestionExplanationPanel
            question={item}
            answer={answer}
            objective={a.learningObjectives.find((o) => o.id === item.learningObjectiveId)?.text}
          />
          {item.structuredExplanation?.references?.map((r, i) => (
            <a key={i} className={s.link} href={r.url} target="_blank" rel="noreferrer">
              {r.title}
            </a>
          ))}
        </>
      )}
    </div>
  );
}
export default function Case({ caseKey, tab, close, next, refresh }: Props) {
  const [detail, setDetail] = useState<Detail>(),
    [draft, edit] = useState<Assessment>(),
    [evidence, record] = useState<Record<string, Evidence>>({}),
    [id, pick] = useState("");
  const [panel, view] = useState("Prüfen"),
    [reason, because] = useState(""),
    [due, when] = useState(""),
    [owner, assign] = useState(""),
    [status, say] = useState(""),
    [error, fail] = useState(""),
    [dirty, mark] = useState(false),
    [saving, wait] = useState(false);
  const [start, begin] = useState(""),
    [end, stop] = useState(""),
    [conflict, compare] = useState<Detail>(),
    [history, show] = useState<Assessment>(),
    [proof, showProof] = useState<{ key: string; data?: Evidence }>(),
    [flags, accept] = useState<string[]>();
  const pane = useRef<HTMLElement>(null);
  const load = useCallback(
    async (fresh = false) => {
      try {
        const detail = await api<Detail>({ op: "detail", key: caseKey, refresh: fresh });
        setDetail(detail);
        edit(detail.draft || detail.assessment);
        record(detail.state.evidence || {});
        pick(detail.row.q);
        fail("");
        compare(undefined);
        accept(undefined);
      } catch (e) {
        fail((e as Error).message);
      }
    },
    [caseKey],
  );
  useEffect(() => {
    void load();
    const reload = () => {
      mark(false);
      void load(true);
    };
    window.addEventListener("atlas:desk-reload", reload);
    return () => window.removeEventListener("atlas:desk-reload", reload);
  }, [load]);
  useEffect(() => {
    view(tab === "Analyse" || tab === "Freigabe" ? tab : "Prüfen");
  }, [tab]);
  const navigate = (p: string) => {
    view(p);
    if (pane.current) pane.current.scrollTop = 0;
  };
  const handle = useRef<() => void>(() => undefined);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handle.current();
      }
    };
    const protect = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("beforeunload", protect);
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("beforeunload", protect);
    };
  }, [close, dirty]);
  const review = useMemo(() => (draft ? analyzeAssessmentQuality(draft) : undefined), [draft]);
  const check = useMemo(
    () =>
      draft && detail
        ? checkSet(
            draft,
            detail.assessment,
            evidence,
            true,
            (!!detail.state.created || !detail.assessment.active) && !detail.state.published,
          )
        : undefined,
    [draft, detail, evidence],
  );
  if (!detail || !draft || !check)
    return (
      <section className={s.detail}>
        <button onClick={close}>Schliessen</button>
        {error ? (
          <p role="alert">
            {error} <button onClick={() => void load(true)}>Erneut laden</button>
          </p>
        ) : (
          <Pending shape="list" layout="feature" label="Frage laden"/>
        )}
      </section>
    );
  const { row: r, assessment: a, state, reports } = detail,
    q = a.questions[r.index],
    current = draft.questions.find((x) => x.id === id) || draft.questions[0],
    base = a.questions.find((x) => x.id === current.id),
    e = evidence[current.id] || empty,
    pending = reports.filter((x) => !x.resolved);
  const active = effective(detail.rules, draft, current.id).values;
  const jump = (option: string) => {
    const node = Array.from(pane.current?.querySelectorAll<HTMLElement>("[data-reported-option]") || []).find(
      (node) => node.dataset.reportedOption === option,
    );
    if (!node) return;
    node.scrollIntoView({ block: "center" });
    (node.matches("button") ? node : node.querySelector("button"))?.focus({ preventScroll: true });
  };
  const index = draft.questions.indexOf(current);
  const changes = changedFields(base, current);
  const change = (v: Assessment) => {
    edit(v);
    mark(true);
    say("Ungesicherte Änderungen");
  };
  const changeQuestion = (v: AssessmentQuestion) =>
    change({ ...draft, questions: draft.questions.map((o) => (o === current ? v : o)) });
  const note = (v: Partial<Evidence>) => {
    record({ ...evidence, [current.id]: { ...e, ...v } });
    mark(true);
  };
  function focus(id: string, msg = "") {
    pick(id);
    navigate("Bearbeiten");
    requestAnimationFrame(() => {
      const container = pane.current?.querySelector("[data-editor]");
      const detail = container?.querySelector("details.question-explanation-editor");
      if (detail) detail.setAttribute("open", "");
      const selector = /Fachquelle/.test(msg)
        ? '[aria-label="Quellentitel"]'
        : /Nachweis|Abgleich/.test(msg)
          ? '[aria-label="Fundstelle"]'
          : /begründung|Erklärung|Lösungsweg/i.test(msg)
            ? "details.question-explanation-editor textarea"
            : /Lösung|Option|Aussage/.test(msg)
              ? '[aria-label="Optionstext"]'
              : "textarea";
      const reported = pending.find((x) => x.optionId)?.optionId;
      const option =
        draft?.questions.find((x) => x.id === id)?.options.findIndex((o) => o.id === reported) ?? -1;
      const field =
        (selector === '[aria-label="Optionstext"]' && option >= 0
          ? container?.querySelectorAll<HTMLElement>(selector)[option]
          : container?.querySelector<HTMLElement>(selector)) ||
        container?.querySelector<HTMLElement>("textarea");
      field?.focus();
      field?.scrollIntoView({ block: "center" });
    });
  }
  async function send(op: string, extra: object = {}, advance = false) {
    if (!detail || saving) return;
    if (op === "save" && !dirty) {
      say("Keine ungesicherten Änderungen.");
      return;
    }

    if (op !== "save" && dirty) {
      fail("Bitte zuerst den Entwurf speichern.");
      return;
    }
    if (!reason.trim()) {
      fail("Bitte einen Grund eintragen.");
      pane.current?.querySelector<HTMLInputElement>('[aria-label="Grund"]')?.focus();
      return;
    }
    fail("");
    wait(true);
    say("Entwurf wird gespeichert");
    try {
      const out = await api<{ version: string }>({
        op,
        key: caseKey,
        reason,
        revision: state.revision,
        version: r.version,
        ...extra,
      });
      mark(false);
      pane.current?.removeAttribute("data-dirty");
      if (["publish", "restore", "pause", "resume", "activate", "archive", "schedule", "cancel"].includes(op))
        clearEkpSelfTest();
      if (["publish", "restore"].includes(op)) {
        const session = await ensureSession();
        const response = await fetch("/api/assessments/" + encodeURIComponent(a.id), {
          cache: "no-store",
          headers: { Authorization: "Bearer " + session?.access_token },
        });
        const live = response.ok ? (await response.json()).assessment : null;
        if (live?.contentVersion !== out.version) {
          say("Gespeichert · Auslieferung noch unbestätigt");
          await load();
          refresh();
          return;
        }
        say("Im Lernbereich bestätigt · " + out.version.slice(0, 8));
      } else say("Gespeichert");
      if (advance) {
        next();
        return;
      }
      await load();
      refresh();
      if (op === "save") navigate("Freigabe");
    } catch (err) {
      const msg = (err as Error).message;
      say(msg.startsWith("Konflikt") ? "Konflikt" : "Speichern fehlgeschlagen");
      fail(msg);
      if (msg.startsWith("Konflikt"))
        compare(await api<Detail>({ op: "detail", key: caseKey }).catch(() => undefined));
    } finally {
      wait(false);
    }
  }
  function decision(action: string, advance = false) {
    void send("review", { action, due: zurich(due), owner, flags: flags || r.flags }, advance);
  }
  function publish(op: string, extra: object = {}) {
    if (
      confirm(
        (labels[op] || op) +
          " · " +
          a.title +
          " · " +
          r.kind +
          " · " +
          a.questions.length +
          " Fragen. Die Änderung gilt für neue Runden. Fortfahren?",
      )
    )
      void send(op, extra);
  }
  handle.current = () => void send("save", { draft, evidence });
  const solved =
    !state.hidden &&
    !state.paused?.includes(r.q) &&
    state.history.some(
      (h) =>
        h.action === "publish" &&
        h.version === r.version &&
        pending.every((x) => h.reports?.includes(x.id) && h.at >= x.updatedAt),
    );
  const preview = { ...draft, quiz: active };
  const promptMessage =
    (state.created || !a.active) && !state.published
      ? "Neues Set · noch nicht ausgeliefert."
      : r.legacy
        ? "Bestandsschutz · Jede Inhaltsänderung prüft alle " + a.questions.length + " Fragen."
        : "Gesamtes Set · " + a.questions.length + " Fragen.";
  return (
    <aside className={s.detail} ref={pane} aria-label="Prüffall" data-dirty={dirty}>
      <div className={s.fix}>
        <div className={s.bar}>
          <strong>
            {r.year} · {r.code} · Frage {r.index + 1} <small> {r.type === "A" ? "Typ A" : "K-prim"}</small>
          </strong>
          <button className={s.icon} onClick={close} aria-label="Frage schliessen">
            <X size={19} />
          </button>
        </div>
        <nav className={s.tabs} aria-label="Fragedetails">
          {["Prüfen", "Bearbeiten", "Entscheiden", "Analyse", "Freigabe", "Verlauf"].map((p) => (
            <button key={p} aria-current={p === panel ? "page" : undefined} onClick={() => navigate(p)}>
              {p}
            </button>
          ))}
        </nav>
        {status && <small role="status">{status}</small>}
        {error && (
          <p role="alert" className={s.warning}>
            {error}
          </p>
        )}
      </div>
      <div className={s.body}>
        {conflict && (
          <div className={s.warning}>
            <b>Serverfassung {conflict.state.revision}</b>
            <p>{(conflict.draft || conflict.assessment).questions.find((o) => o.id === current.id)?.stem}</p>
            <p>
              Abweichende Felder ·{" "}
              {changedFields(
                current,
                (conflict.draft || conflict.assessment).questions.find((o) => o.id === current.id),
              )
                .map((x) => fields[x] || x)
                .join(", ")}
            </p>
            <button
              className={s.link}
              onClick={() => saveFile(JSON.stringify(draft, null, 2), "ATLAS-Entwurf.json", "application/json")}
            >
              Eigene Fassung sichern
            </button>{" "}
            <button
              className={s.link}
              onClick={() => {
                if (canLeave()) {
                  mark(false);
                  void load();
                }
              }}
            >
              Serverfassung laden
            </button>
          </div>
        )}
        {panel === "Prüfen" && (
          <>
            <div className={s.finding}>
              <div className={s.bar}>
                <strong>
                  <b data-rank={r.priority}>P{r.priority}</b> {r.reason}
                </strong>
                <button className={s.link} onClick={() => focus(r.q, r.reason)}>
                  Korrigieren <ArrowRight size={15} />
                </button>
              </div>
              <p>
                {promptMessage}{" "}
                {check.errors.length
                  ? check.errors.length + " Freigabehindernisse."
                  : "Keine technischen Hindernisse."}
              </p>
            </div>
            {reports.length > 0 && (
              <details open className={s.block}>
                <summary>
                  {pending.length} {pending.length === 1 ? "offene Meldung" : "offene Meldungen"} ·{" "}
                  {reports.length} insgesamt
                </summary>
                {reports.map((x) => (
                  <div key={x.id} className={s.report}>
                    <small>
                      {stamp(x.updatedAt)} · {x.resolved ? "Erledigt" : "Offen"} · {x.reason}
                      {x.optionId && (
                        <>
                          {" "}
                          ·{" "}
                          {!x.resolved && q.options.some((o) => o.id === x.optionId) ? (
                            <button className={s.jump} onClick={() => jump(x.optionId!)}>
                              Option {x.optionId}
                            </button>
                          ) : (
                            "Option " + x.optionId
                          )}
                        </>
                      )}
                    </small>
                    <p>{x.note || "Ohne Zusatztext"}</p>
                    {x.stem !== q.stem && <small>Damals · {x.stem}</small>}
                  </div>
                ))}
              </details>
            )}
            <Preview
              a={a}
              q={q}
              original
              highlighted={pending.flatMap((x) => (x.optionId ? [x.optionId] : []))}
            />
            <details className={s.block}>
              <summary>Originalquelle und Lernziel</summary>
              <p>{a.sourceSummary || "Keine Folienangabe hinterlegt"}</p>
              <p>
                {a.learningObjectives.find((o) => o.id === q.learningObjectiveId)?.text || "Lernziel unbekannt"}
              </p>
              <p>{q.structuredExplanation?.sourceNote}</p>
              <p>{evidence[q.id]?.source}</p>
              {state.original && (
                <button
                  className={s.link}
                  onClick={() =>
                    void api<Assessment>({ op: "history", key: caseKey, from: state.original })
                      .then(show)
                      .catch((e) => fail(e.message))
                  }
                >
                  Ursprungsfassung zeigen
                </button>
              )}
              {history && <p>{history.questions.find((x) => x.id === q.id)?.stem}</p>}
            </details>
            <Comments id={r.id} q={r.q} />
            <button className={s.link} onClick={() => navigate("Entscheiden")}>
              Entscheidung festhalten <ArrowRight size={16} />
            </button>
          </>
        )}
        {panel === "Bearbeiten" && (
          <div className={s.form} data-editor>
            <div className={s.bar}>
              <strong>Entwurf · Nr. {index + 1}</strong>
              <button className={s.link} onClick={() => navigate("Vorschau")}>
                Quizvorschau <ArrowRight size={15} />
              </button>
            </div>
            <p className={s.subtle}>
              {promptMessage} {check.errors.length} offene Punkte
            </p>
            <label>
              Frage im Entwurf
              <select value={current.id} onChange={(ev) => pick(ev.target.value)}>
                {draft.questions.map((o, i) => (
                  <option key={o.id} value={o.id}>
                    Nr. {i + 1} · {o.stem.slice(0, 65)}
                  </option>
                ))}
              </select>
            </label>
            <details className={s.block}>
              <summary>Set und Lernziele bearbeiten</summary>
              <div className={s.form}>
                {(["title", "lectureCode", "sourceSummary"] as const).map((k, i) => (
                  <label key={k}>
                    {["Titel", "Code", "Quellennachweis"][i]}
                    <input
                      disabled={r.kind.startsWith("EKP") && k !== "sourceSummary"}
                      value={draft[k]}
                      onChange={(ev) => change({ ...draft, [k]: ev.target.value })}
                    />
                  </label>
                ))}
                <label>
                  Fach
                  <select
                    value={draft.subject}
                    onChange={(ev) => change({ ...draft, subject: ev.target.value as Assessment["subject"] })}
                  >
                    {assessmentSubjectsForBlock(draft.block).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Studienzuordnung
                  <select
                    disabled={r.kind !== "Übung"}
                    value={draft.block}
                    onChange={(ev) => change({ ...draft, block: ev.target.value })}
                  >
                    {[...new Set([draft.block, ...blockChoices])].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                {draft.learningObjectives.map((o, i) => (
                  <label key={o.id}>
                    Lernziel {i + 1}
                    <input
                      value={o.text}
                      onChange={(ev) =>
                        change({
                          ...draft,
                          learningObjectives: draft.learningObjectives.map((x) =>
                            x.id === o.id ? { ...o, text: ev.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <button
                  className={s.link}
                  onClick={() =>
                    change({
                      ...draft,
                      learningObjectives: [
                        ...draft.learningObjectives,
                        { id: "lo-" + crypto.randomUUID(), text: "" },
                      ],
                    })
                  }
                >
                  Lernziel hinzufügen
                </button>
              </div>
            </details>
            <QuestionEditor
              question={current}
              objectives={draft.learningObjectives}
              qualityAnalysis={review?.questions[index]}
              onChange={changeQuestion}
              onMove={(n) => {
                const qs = [...draft.questions];
                if (!qs[index + n]) return;
                [qs[index], qs[index + n]] = [qs[index + n], qs[index]];
                change({ ...draft, questions: qs });
              }}
              onDelete={
                base
                  ? undefined
                  : () => {
                      if (confirm("Neue Frage aus Entwurf entfernen?")) {
                        change({ ...draft, questions: draft.questions.filter((v) => v.id !== current.id) });
                        pick(q.id);
                      }
                    }
              }
            />
            <div className={s.line}>
              <button
                className={s.link}
                onClick={() =>
                  changeQuestion({
                    ...current,
                    options: [...current.options, { id: "o-" + crypto.randomUUID(), text: "", correct: false }],
                  })
                }
              >
                Option ergänzen
              </button>
              <button
                className={s.link}
                onClick={() => {
                  const choice = prompt(
                    "Welche Option entfernen?\n" +
                      current.options.map((o, i) => i + 1 + " · " + o.text).join("\n"),
                  );
                  const o = current.options[Number(choice) - 1];
                  if (
                    !o ||
                    !confirm(
                      o.text +
                        " · " +
                        (o.correct ? "richtig" : "falsch") +
                        " · " +
                        (current.structuredExplanation?.wrongAnswerExplanations[o.id] || "ohne Begründung") +
                        " entfernen?",
                    )
                  )
                    return;
                  const v = structuredClone(current);
                  v.options.splice(Number(choice) - 1, 1);
                  if (v.structuredExplanation) delete v.structuredExplanation.wrongAnswerExplanations[o.id];
                  changeQuestion(v);
                }}
              >
                Option entfernen
              </button>
            </div>
            <label>
              Typische Verwechslungen
              <input
                value={current.commonConfusions?.join(", ") || ""}
                onChange={(ev) => changeQuestion({ ...current, commonConfusions: ev.target.value.split(",") })}
              />
            </label>
            <label>
              Quellenqualität
              <select
                value={current.sourceReliability}
                onChange={(ev) =>
                  changeQuestion({
                    ...current,
                    sourceReliability: ev.target.value as AssessmentQuestion["sourceReliability"],
                  })
                }
              >
                {["high", "medium", "low", "insufficient_source"].map((k, i) => (
                  <option value={k} key={k}>
                    {["Hoch", "Mittel", "Tief", "Unzureichend"][i]}
                  </option>
                ))}
              </select>
            </label>
            <h3>Interner Nachweis</h3>
            <label>
              Vorlesung, Folie oder Seite
              <input
                aria-label="Fundstelle"
                value={e.source}
                onChange={(ev) => note({ source: ev.target.value })}
              />
            </label>
            <label>
              Prüfdatum
              <input type="date" value={e.date} onChange={(ev) => note({ date: ev.target.value })} />
            </label>
            {r.kind === "Übung" && (
              <>
                {!e.anki && <small>Anki-Abgleich ausstehend</small>}
                <label>
                  Unterstapel und Stand
                  <input value={e.anki} onChange={(ev) => note({ anki: ev.target.value })} />
                </label>
                <label>
                  Abrufziel, Entscheidung und Lösungsweg
                  <textarea value={e.comparison} onChange={(ev) => note({ comparison: ev.target.value })} />
                </label>
                {current.type === "KPRIM" &&
                  current.options.map((o) => (
                    <label key={o.id}>
                      {o.text}
                      <input
                        placeholder="Abgleich dieser Aussage"
                        value={e.options?.[o.id] || ""}
                        onChange={(ev) => note({ options: { ...e.options, [o.id]: ev.target.value } })}
                      />
                    </label>
                  ))}
              </>
            )}
            <details className={s.block}>
              <summary>Aktiv und Entwurf · {changes.length} Felder geändert</summary>
              <Diff before={base} after={current} />
            </details>
            {check.issues[current.id]?.map((msg) => (
              <button key={msg} className={s.warning} onClick={() => focus(current.id, msg)}>
                {msg}
              </button>
            ))}
            <button
              className={s.link}
              onClick={() => {
                const id = (r.kind.startsWith("EKP") ? "ekp-" : "q-") + crypto.randomUUID();
                change({
                  ...draft,
                  questions: [
                    ...draft.questions,
                    {
                      id,
                      reviewStatus: "draft",
                      stem: "",
                      type: "A",
                      tags: r.kind === "Übung" ? [] : [r.kind === "EKP-Selbsttest" ? "Selbsttest" : "Altfrage"],
                      difficulty: 3,
                      sourceReliability: "medium",
                      learningObjectiveId: draft.learningObjectives[0]?.id || "",
                      options: ["A", "B", "C", "D", "E"].map((id) => ({ id, text: "", correct: false })),
                      trap: "",
                      explanation: "",
                    },
                  ],
                });
                focus(id);
              }}
            >
              {r.kind === "Übung" ? "Neuer Lerngegenstand · eigene ID" : "Originalfrage ergänzen"}
            </button>
          </div>
        )}
        {panel === "Vorschau" && (
          <>
            <button className={s.link} onClick={() => navigate("Bearbeiten")}>
              Zurück zum Entwurf
            </button>
            <Preview a={preview} q={{ ...current, shuffleOptions: active.shuffle }} />
          </>
        )}
        {panel === "Entscheiden" && (
          <>
            <h3>Offene Hinweise</h3>
            {r.flags.map((flag) => (
              <label className={s.line} key={flag}>
                <input
                  type="checkbox"
                  checked={(flags || r.flags).includes(flag)}
                  onChange={(ev) =>
                    accept(
                      ev.target.checked
                        ? [...(flags || r.flags), flag]
                        : (flags || r.flags).filter((x) => x !== flag),
                    )
                  }
                />
                {qualityFlagLabel(flag)}
              </label>
            ))}
            <div className={s.line}>
              <button className={s.soft} onClick={() => decision("accept")}>
                Begründet akzeptieren
              </button>
              <button className={s.soft} onClick={() => decision("mark")}>
                Vormerken
              </button>
              <button className={s.soft} onClick={() => decision("reopen")}>
                Erneut öffnen
              </button>
              <button className={s.soft} onClick={() => decision("note")}>
                Notiz speichern
              </button>
            </div>
            <label>
              Wiedervorlage · Zürich
              <input type="datetime-local" value={due} onChange={(ev) => when(ev.target.value)} />
            </label>
            <button className={s.soft} onClick={() => decision("defer")}>
              Zurückstellen bis …
            </button>
            <label>
              Verantwortlich
              <input value={owner} onChange={(ev) => assign(ev.target.value)} />
            </label>
            <button className={s.soft} onClick={() => decision("refer")}>
              Fachlich prüfen lassen
            </button>
            <button className={s.link} onClick={() => publish(r.paused ? "resume" : "pause")}>
              {r.paused ? "Frage reaktivieren" : "Nur diese Frage pausieren"}
            </button>
            {pending.length > 0 && (
              <button
                className={s.link}
                onClick={() =>
                  void send(
                    "resolve",
                    { action: "separate", reports: pending.map((x) => x.id), stamp: detail.reportStamp },
                    true,
                  )
                }
              >
                Separat begründet abschliessen und weiter
              </button>
            )}
          </>
        )}
        {panel === "Analyse" && <Analysis detail={detail} />}
        {panel === "Freigabe" && (
          <>
            <h3>{promptMessage}</h3>
            <p>
              {r.kind} ·{" "}
              {r.kind === "Übung"
                ? "Übungsbereich"
                : r.kind === "EKP-Selbsttest"
                  ? "Übung ohne Altfragen-Freigabe"
                  : "Persönliche Altfragen-Freigabe"}{" "}
              · Aktiv {r.version.slice(0, 8)}
            </p>
            <p>
              {check.errors.length ? check.errors.length + " Hindernisse" : "Technische Prüfung bestanden"} ·{" "}
              {dirty ? "Lokale Änderungen" : state.draft ? "Entwurf gespeichert" : "Kein offener Entwurf"}
            </p>
            <div className={s.batch}>
              {check.errors.map((msg, i) => (
                <button
                  className={s.link}
                  key={i}
                  onClick={() => focus(draft.questions.find((x) => msg.startsWith(x.id + " ·"))?.id || id, msg)}
                >
                  {msg}
                </button>
              ))}
            </div>
            <Diff before={base} after={current} />
            <div className={s.line}>
              <button className={s.soft} onClick={() => navigate("Vorschau")}>
                Quizvorschau
              </button>
              <button className={s.soft} onClick={() => navigate("Bearbeiten")}>
                Bearbeiten
              </button>
            </div>
            <button
              className={s.primary}
              disabled={dirty || !state.draft || !!check.errors.length || saving}
              onClick={() => publish("publish")}
            >
              Set freigeben
            </button>
            <details className={s.block}>
              <summary>Zeitfenster und Sichtbarkeit</summary>
              <label>
                Start in Zürich
                <input type="datetime-local" value={start} onChange={(e) => begin(e.target.value)} />
              </label>
              <label>
                Ende in Zürich
                <input type="datetime-local" value={end} onChange={(e) => stop(e.target.value)} />
              </label>
              <p>Danach gilt die vorherige Fassung. Die bestehende Zugriffsgruppe bleibt erhalten.</p>
              {state.pending && (
                <p>
                  {stamp(state.pending.start)} – {stamp(state.pending.end)} Uhr · Europe/Zurich
                </p>
              )}
              {start && end && (
                <p>
                  {zurich(start) && zurich(end) && zurich(end) > zurich(start)
                    ? stamp(zurich(start)) + " – " + stamp(zurich(end)) + " Uhr · " + r.kind
                    : "Bitte ein eindeutiges Zürcher Zeitfenster wählen."}
                </p>
              )}
              {state.pending && Date.parse(state.pending.end) > Date.now() ? (
                <button className={s.link} onClick={() => publish("cancel")}>
                  Zeitfenster aufheben
                </button>
              ) : (
                <button
                  className={s.link}
                  disabled={!state.draft || !!check.errors.length || !zurich(start) || !zurich(end)}
                  onClick={() => publish("schedule", { start: zurich(start), end: zurich(end) })}
                >
                  Freigabe planen
                </button>
              )}
              <button
                disabled={(!!state.created || !a.active) && !state.published}
                className={s.link}
                onClick={() => publish(r.hidden ? "activate" : "archive")}
              >
                {r.hidden ? "Set wieder aktivieren" : "Set archivieren"}
              </button>
              {state.draft && (!state.created || state.published) && (
                <button className={s.link} onClick={() => publish("discard")}>
                  Entwurf verwerfen
                </button>
              )}
            </details>
            <details className={s.block}>
              <summary>Import und Export</summary>
              <button
                className={s.link}
                onClick={() => saveFile(JSON.stringify(draft, null, 2), a.id + ".json", "application/json")}
              >
                Set als JSON
              </button>
              <input
                type="file"
                accept=".json"
                aria-label="Set importieren"
                onChange={async (ev) => {
                  const file = ev.target.files?.[0];
                  if (!file) return;
                  try {
                    const raw = JSON.parse(await file.text());
                    const parsed = validateAssessment(raw);
                    if (!parsed.ok) throw Error(parsed.errors.join(" · "));
                    if (raw.id !== a.id) throw Error("Anderes Set. Die aktive Fassung bleibt erhalten.");
                    const added = mc1ImportEvidence(a, parsed.value, raw.editorialEvidence);
                    const n = Object.keys(added).length;
                    const note = n ? " Neue interne Nachweise werden übernommen (" + n + ")." : "";
                    if (confirm("Lokalen Entwurf durch " + parsed.value.questions.length + " Fragen ersetzen?" + note)) {
                      if (n) record({ ...added, ...evidence });
                      change(parsed.value);
                    }
                  } catch (err) {
                    fail((err as Error).message);
                  }
                }}
              />
            </details>
            <details className={s.block}>
              <summary>Wirksame Einstellungen</summary>
              <Rules detail={detail} />
            </details>
          </>
        )}
        {panel === "Verlauf" && (
          <>
            {state.original && (
              <button className={s.link} onClick={() => publish("restore", { from: state.original })}>
                Ursprungsfassung wiederherstellen
              </button>
            )}
            {state.history.map((h, i) => (
              <article key={i} className={s.block}>
                <b>
                  {labels[h.action] || h.action} · {stamp(h.at)}
                </b>
                <p>{h.reason}</p>
                <small>
                  {h.actor} · {h.q} · {h.reports?.length || 0} Meldungen
                </small>
                <p>{h.changes.slice(0, 12).join(", ")}</p>
                {h.proof && (
                  <button
                    className={s.link}
                    onClick={() =>
                      void api<{ evidence: Record<string, Evidence> }>({
                        op: "proof",
                        key: caseKey,
                        from: h.proof,
                      })
                        .then((result) => showProof({ key: h.proof!, data: result.evidence[q.id] }))
                        .catch((e) => fail(e.message))
                    }
                  >
                    Nachweis anzeigen
                  </button>
                )}
                {h.proof && proof?.key === h.proof && (
                  <p>
                    {proof.data
                      ? [
                          proof.data.date,
                          proof.data.source,
                          proof.data.anki,
                          proof.data.comparison,
                          ...Object.entries(proof.data.options || {}).map(([o, v]) => o + " · " + v),
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "Kein Einzelbeleg für diese Frage."}
                  </p>
                )}
                {h.version && (
                  <button
                    className={s.link}
                    onClick={() =>
                      void api<Assessment>({ op: "history", key: caseKey, from: h.version })
                        .then(show)
                        .catch((e) => fail(e.message))
                    }
                  >
                    Vergleichen
                  </button>
                )}
                {h.version &&
                  ["publish", "restore", "schedule"].includes(h.action) &&
                  h.version !== r.version &&
                  (!h.start || Date.parse(h.start) <= Date.now()) && (
                    <button className={s.link} onClick={() => publish("restore", { from: h.version })}>
                      Wiederherstellen
                    </button>
                  )}
              </article>
            ))}
            {!state.history.length && <p>Keine redaktionellen Änderungen protokolliert.</p>}
            {history && <Diff before={q} after={history.questions.find((x) => x.id === q.id)} />}
          </>
        )}
      </div>
      <div className={s.foot}>
        {(dirty || !["Prüfen", "Analyse"].includes(panel) || (solved && !!pending.length)) && (
          <input
            aria-label="Grund"
            placeholder="Grund für die Änderung"
            value={reason}
            onChange={(ev) => because(ev.target.value)}
          />
        )}
        <div className={s.bar}>
          {solved && !!pending.length ? (
            <button
              className={s.primary}
              disabled={saving}
              onClick={() =>
                void send(
                  "resolve",
                  { action: "fixed", reports: pending.map((x) => x.id), stamp: detail.reportStamp },
                  true,
                )
              }
            >
              {pending.length} {pending.length === 1 ? "Meldung" : "Meldungen"} abschliessen und weiter
            </button>
          ) : panel === "Entscheiden" ? (
            <button disabled={saving} className={s.primary} onClick={() => decision("accept", true)}>
              Speichern und weiter
            </button>
          ) : dirty || panel === "Bearbeiten" || panel === "Vorschau" ? (
            <button className={s.primary} disabled={saving || !dirty} onClick={() => handle.current()}>
              Entwurf speichern
            </button>
          ) : panel === "Prüfen" ? (
            <button className={s.link} onClick={() => navigate("Entscheiden")}>
              Entscheiden
            </button>
          ) : null}
          <button
            className={s.link}
            disabled={saving}
            onClick={() => {
              if (canLeave()) next();
            }}
          >
            Nächster Fall <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}
function Diff({ before, after }: { before?: AssessmentQuestion; after?: AssessmentQuestion }) {
  return (
    <>
      {changedFields(before, after).map((key) => (
        <details key={key} className={s.block}>
          <summary>
            {fields[key] || key} <ChevronDown size={15} />
          </summary>
          <div className={s.diff}>
            {[before, after].map((q, i) => (
              <div key={i}>
                <b>{i ? "Vergleich" : "Aktiv"}</b>
                <pre>
                  {JSON.stringify(q?.[key as keyof AssessmentQuestion] ?? "–", null, 2).replace(
                    /data:image[^"]+/g,
                    "Bilddaten",
                  )}
                </pre>
              </div>
            ))}
          </div>
        </details>
      ))}
    </>
  );
}
