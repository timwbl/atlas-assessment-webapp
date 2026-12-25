"use client";
import { useState } from "react";
import { qualityFlagLabel, inferDifficulty, difficultyLabel, bloomLabel } from "@/lib/questionQuality";
import { ruleVersion, type Detail, type Stats } from "@/lib/editorial/model";
import { useRead, Status } from "./client";
import s from "./Desk.module.css";
const guidance: Record<string, string> = {
  all_true_kprim: "Alle vier Aussagen sind richtig. Originalschlüssel vergleichen.",
  all_false_kprim: "Alle vier Aussagen sind falsch. Schlüssel unverändert am Original prüfen.",
  redundant_statements: "Ähnliche Wörter in mehreren Aussagen. Eigenständigkeit prüfen.",
  trivial_negation: "Aussagen unterscheiden sich hauptsächlich durch eine Verneinung.",
  length_imbalance: "Aussagelängen vergleichen. Verrät die Länge die Lösung?",
  weak_distractor: "Absolute Formulierungen und unplausible Alternativen prüfen.",
  dependent_statements: "Verweise auf andere Aussagen lösen.",
  too_recall_heavy: "Abrufsignal im Stamm. Eine Anwendung prüfen.",
  name_recall: "Namensabfrage mit dem Lernziel vergleichen.",
  missing_explanation: "Kernbegründung nachtragen.",
  missing_wrong_answer_explanations: "Fehlende Begründungen je stabiler Optionskennung ergänzen.",
  unclear_stem: "Die Entscheidungsfrage ist sehr kurz oder unspezifisch.",
  ambiguous_answer: "Anzahl korrekter Optionen prüfen.",
  too_easy: "Redaktionelle Schwierigkeit und Denkleistung vergleichen.",
  insufficient_transfer: "Anwendungsbezug prüfen.",
  low_concept_depth: "Lösungsweg und fachlichen Mechanismus präzisieren.",
  duplicate_concept:
    "Geteiltes Konzept im Set. Nur gleicher Lösungsweg und gleiche Entscheidung sprechen für eine Doppelung.",
  missing_learning_objective: "Lernziel mit den Folien abgleichen.",
  missing_block_mapping: "Studienzuordnung prüfen.",
};
export default function Analysis({ detail }: { detail: Detail }) {
  const { row: r, assessment: a } = detail,
    q = a.questions[r.index];
  const [mode, set] = useState(""),
    [days, period] = useState(0),
    [attempt, kind] = useState("first");
  const result = useRead<{ current?: Stats; previous?: Stats; unversioned?: number }>({
    op: "stats",
    key: r.key,
    mode,
    days,
    attempt,
  });
  const v = result.data?.current,
    prev = result.data?.previous;
  const p = (n: number, d: number) => (d ? Math.round((n / d) * 100) + " %" : "–");
  const similar = a.questions.filter(
    (other) => other.id !== q.id && other.concepts?.some((c) => r.concepts.includes(c)),
  );
  const wrong =
    q.type === "A"
      ? q.options
          .filter((o) => !o.correct && v?.options[o.id])
          .sort((a, b) => (v?.options[b.id].chosen || 0) - (v?.options[a.id].chosen || 0))
      : [];
  const n = v?.n || 0,
    rate = (v?.rate || 0) / 100;
  const half =
      (1.96 * Math.sqrt((rate * (1 - rate)) / Math.max(1, n) + 0.96 / Math.max(1, n * n))) /
      (1 + 3.84 / Math.max(1, n)),
    center = (rate + 1.92 / Math.max(1, n)) / (1 + 3.84 / Math.max(1, n));
  return (
    <>
      <h3>Technische Prüfung</h3>
      <p>{detail.issues[q.id]?.join(" · ") || "Keine technischen Hindernisse für diese Frage."}</p>
      <h3>Didaktische Hinweise · {ruleVersion}</h3>
      {r.flags.map((flag) => (
        <details key={flag} className={s.block}>
          <summary>{qualityFlagLabel(flag)}</summary>
          <p>{guidance[flag]}</p>
          <small>
            {r.kind} · {r.code} · Prüfhinweis
          </small>
        </details>
      ))}
      {!r.flags.length && <small>Keine offenen Hinweise.</small>}
      {similar.length > 0 && (
        <details className={s.block}>
          <summary>{similar.length} verwandte Fragen</summary>
          {similar.map((x) => (
            <div className={s.diff} key={x.id}>
              {[q, x].map((o) => (
                <div key={o.id}>
                  <b>{o.stem}</b>
                  <p>{o.questionGoal}</p>
                  <small>{o.structuredExplanation?.correctReasoning || o.explanation}</small>
                </div>
              ))}
            </div>
          ))}
        </details>
      )}
      <h3>Beobachtete Antworten</h3>
      <div className={s.line}>
        <select aria-label="Modus" value={mode} onChange={(e) => set(e.target.value)}>
          <option value="">Alle Modi</option>
          <option value="training">Training</option>
          <option value="exam">Prüfung</option>
        </select>
        <select aria-label="Versuchsart" value={attempt} onChange={(e) => kind(e.target.value)}>
          <option value="first">Erster beobachteter Versuch</option>
          <option value="repeat">Wiederholungen</option>
        </select>
        <select aria-label="Zeitraum" value={days} onChange={(e) => period(Number(e.target.value))}>
          <option value="0">Gesamte Historie</option>
          <option value="7">7 Tage</option>
          <option value="30">30 Tage</option>
        </select>
      </div>
      <Status value={result} />
      <p>
        Redaktion · {q.difficultyLevel ? difficultyLabel(q.difficultyLevel) : "–"} · Schätzung ·{" "}
        {difficultyLabel(inferDifficulty(q, r.bloom as "recall"))} · {bloomLabel(r.bloom as "recall")}
      </p>
      {v ? (
        <>
          <h3>
            {Math.round(v.rate)} % vollständig richtig · n = {n}
          </h3>
          <p>
            {attempt === "first"
              ? "95-%-Intervall " +
                p(Math.max(0, center - half), 1) +
                " bis " +
                p(Math.min(1, center + half), 1)
              : "Wiederholungen derselben Konten"}{" "}
            · {v.accountCount} Konten · {v.mean.toFixed(2)} Punkte im Mittel
          </p>
          {n < 30 && <small>Kleine Gruppe. Den Unterschied anhand weiterer Beobachtungen prüfen.</small>}
          {r.signal && (
            <p>
              Die Erstlösungsquote der als leicht oder mittel eingestuften Frage liegt in der Gesamthistorie
              unter der eingestellten Warnschwelle.
            </p>
          )}
          {wrong.length > 0 && (
            <p>
              {v.options[wrong[0].id].chosen
                ? "Am häufigsten gewählte falsche Antwort · " +
                  wrong[0].id +
                  " (" +
                  v.options[wrong[0].id].chosen +
                  " von " +
                  n +
                  "). "
                : "Keine falsche Option gewählt. "}
              {wrong.some((o) => v.options[o.id].chosen / n < 0.05)
                ? "Unter 5 % · " +
                  wrong
                    .filter((o) => v.options[o.id].chosen / n < 0.05)
                    .map((o) => o.id)
                    .join(", ")
                : ""}
            </p>
          )}
          <small>
            {v.open} unbeantwortet · {v.part} unvollständig · {v.full} volle, {v.half} halbe, {v.zero} null
            Punkte bei vollständigen Antworten.
          </small>
          {q.options.map((o) => {
            const b = v.options[o.id],
              hits = q.type === "A" ? b?.chosen : o.correct ? b?.yes : b?.no;
            return (
              <div key={o.id} className={s.block}>
                <p>
                  <strong>
                    {o.id} · {o.correct ? "Richtig" : "Falsch"}
                  </strong>{" "}
                  {o.text}
                </p>
                <div className={s.bar}>
                  <span className={s.track}>{hits != null && <i style={{ width: p(hits, n) }} />}</span>
                  <b>{hits == null ? "–" : hits + " · " + p(hits, n)}</b>
                </div>
                {q.type === "KPRIM" && b && (
                  <small>
                    Als richtig {b.yes} · als falsch {b.no} ·{" "}
                    {o.correct ? "fälschlich verneint " + b.no : "fälschlich bejaht " + b.yes} · fehlend{" "}
                    {b.missing}
                  </small>
                )}
              </div>
            );
          })}
          <p>
            Trennschärfe ·{" "}
            {v.correlation == null
              ? "Nicht bestimmbar. Zu wenige vergleichbare Serien oder keine Streuung."
              : v.correlation.toFixed(2) + " · n = " + v.comparable}
          </p>
          <p>
            Sichere Fehler · {v.confidentWrong ?? "–"} · Zeit · {v.seconds ?? "–"}
          </p>
          <p>
            Vorversion ·{" "}
            {prev
              ? Math.round(prev.rate) +
                " % bei " +
                prev.n +
                " Versuchen · Änderung " +
                (v.rate > prev.rate ? "+" : "") +
                Math.round(v.rate - prev.rate) +
                " Prozentpunkte"
              : "–"}{" "}
            · Unterschiede belegen keine Ursache.
          </p>
        </>
      ) : (
        !result.pending &&
        !result.error && <p>– Keine auswertbare Gruppe mit mindestens zehn Konten für diese Fassung.</p>
      )}
      <small>
        Nenner sind vollständige Antworten in der gewählten Gruppe. Erste beobachtete Antwort je Konto,
        Originalfrage und Fassung vor dem Zeitfilter. Offene und teilweise beantwortete Fragen separat.{" "}
        {result.data?.unversioned ?? "–"} Einträge ohne Versionsbeleg. Der Vergleich nutzt dieselben Filter für
        beide Fassungen. Meldungen je 1’000 Bearbeitungen sind ohne vollständige Historie nicht belegt.
      </small>
    </>
  );
}
