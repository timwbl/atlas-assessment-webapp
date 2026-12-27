"use client";

import { useState } from "react";
import { QuizEngine } from "@/components/QuizEngine";
import { AdminAltfragenCatalogImport } from "@/components/AdminMc1CatalogImport";
import { managedCatalog, managedCatalogs } from "@/lib/managedAltfragen";
import { validateAssessment } from "@/lib/assessmentValidator";
import { effective, type Data, type Detail, type ListResult, type Evidence } from "@/lib/editorial/model";
import type { Assessment } from "@/lib/types";
import { api, go, number, Status, useRead, Warnings } from "./client";
import s from "./Desk.module.css";

export default function Catalogs({ type }: { type: "altfragen" | "assessment" }) {
  const [query, search] = useState(""),
    [message, say] = useState(""),
    [busy, wait] = useState(false),
    [preview, show] = useState<Assessment>(),
    [upload, stage] = useState<Assessment>(),
    [proof, setProof] = useState<Record<string, Evidence>>(),
    [reason, explain] = useState("");
  const past = type === "altfragen";
  const result = useRead<{ data: Data }>({ op: "coverage", filters: { view: "all" } }),
    sets = result.data?.data.sets;
  const list = sets?.filter(
    (a) =>
      (a.kind === "Übung" || a.kind === "EKP-Selbsttest") === (type === "assessment") &&
      [a.title, a.scope, a.year, a.code, a.kind].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  async function open(id: string, quiz = false) {
    wait(true);
    say("");
    try {
      const filters = { view: "all", id, sort: "index" };
      const r = await api<ListResult>({ op: "list", filters });
      const key = r.rows[0]?.key;
      if (!key) throw Error("Kein gültiger Eintrag. Quelle erneut prüfen.");
      if (!quiz) {
        go("quality", filters, key, "Freigabe");
        return;
      }
      const d = await api<Detail>({ op: "detail", key });
      const a = d.draft || d.assessment;
      const quizRules = effective(d.rules, a).values;
      if (!validateAssessment(a).ok)
        throw Error("Vor der Gesamtvorschau die technischen Fehler im Entwurf beheben.");
      show({
        ...a,
        quiz: quizRules,
        questions: a.questions.map((q) => ({
          ...q,
          shuffleOptions: effective(d.rules, a, q.id).values.shuffle,
        })),
      });
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function create() {
    if (!upload) return;
    wait(true);
    say("");
    try {
      const r = await api<{ id: string; key: string }>({ op: "create", draft: upload, evidence: proof, reason });
      go("quality", { view: "all", id: r.id, sort: "index" }, r.key, "Freigabe");
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (preview)
    return (
      <>
        <div className={s.bar}>
          <h2>Vorschau · {preview.lectureCode}</h2>
          <button className="btn-secondary" onClick={() => show(undefined)}>
            Zurück zu den Sets
          </button>
        </div>
        <QuizEngine
          preview
          assessment={preview}
          initialMode={preview.quiz?.mode === "exam" ? "exam" : "training"}
        />
      </>
    );
  return (
    <div className={s.root}>
      <Status value={result} />
      <Warnings items={result.data?.data.warnings} />
      {past && (
        <details className={s.surface}>
          <summary>Erstimport für geschützte Kataloge</summary>
          <AdminAltfragenCatalogImport onImported={result.refresh} />
        </details>
      )}
      <details className={s.surface}>
        <summary>{past ? "Block-Altfragen als Entwurf importieren" : "Neue Übung als Entwurf importieren"}</summary>
        {past ? (
          <>
            <p>Pro Block eine JSON-Datei mit der passenden Kennung und Blockbezeichnung importieren. Der Entwurf bleibt bis zur Freigabe privat.</p>
            {managedCatalogs.map(slot => (
              <div className={s.rule} key={slot.catalogId}>
                <strong>{slot.label} · {slot.exam} · {slot.subtitle}</strong>
                <small>{!sets ? "Wird geprüft" : sets.some(a => a.id === slot.catalogId) ? "Bereits angelegt" : "Noch leer"}</small>
                <span className="break-words"><code>{slot.catalogId}</code> · {slot.catalogBlock}</span>
              </div>
            ))}
          </>
        ) : <p>
          Hinterlege zu jeder Frage die Fundstelle und den Abgleich mit den Anki-Karten. Fehlt der passende
          Stapel, halte das im Nachweis fest. Bis zur Freigabe bleibt der Entwurf privat.
        </p>}
        <input
          aria-label={past ? "Block-Altfragen importieren" : "Neue Übung importieren"}
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            stage(undefined);
            setProof(undefined);
            say("");
            if (!file) return;
            try {
              if (file.size > 4800000) throw Error("Datei zu gross. Bilder zuerst verkleinern.");
              const raw = JSON.parse(await file.text());
              const r = validateAssessment(raw);
              if (!r.ok) throw Error(r.errors.slice(0, 8).join(" · "));
              if (!raw.id || raw.questions.some((q: { id?: string }) => !q.id))
                throw Error("Stabile IDs für Set und Fragen sind erforderlich.");
              const slot = managedCatalog(r.value.id);
              if (past && (!slot || r.value.block !== slot.catalogBlock))
                throw Error("Kennung und Block müssen zum selben Altfragenkatalog gehören.");
              if (!past && slot) throw Error("Block-Altfragen unter «Altfragen» importieren.");
              if (sets?.some((a) => a.id === r.value.id))
                throw Error(
                  "Set besteht bereits. Unter Freigabe → Import und Export die Fassungen vergleichen.",
                );
              setProof(raw.editorialEvidence);
              stage(r.value);
            } catch (error) {
              say(error instanceof SyntaxError ? "Keine gültige JSON-Datei." : (error as Error).message);
            }
          }}
        />
        {upload && (
          <>
            <p>
              {upload.lectureCode} · {upload.title} · {upload.questions.length} Fragen · {upload.block}
              {proof && " · " + Object.keys(proof).length + " interne Nachweise"}
            </p>
            <input
              aria-label="Importgrund"
              value={reason}
              placeholder="Grund für den Import"
              onChange={(e) => explain(e.target.value)}
            />
            <button className={s.primary} disabled={busy || !reason.trim()} onClick={() => void create()}>
              Entwurf anlegen und prüfen
            </button>
          </>
        )}
      </details>
      {message && (
        <p role="alert" className={s.warning}>
          {message}
        </p>
      )}
      <section className={s.surface}>
        <div className={s.bar}>
          <h2>{number(list?.length)} Sets</h2>
          <input
            type="search"
            aria-label="Sets durchsuchen"
            placeholder="Titel, Code oder Block"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <p>
          Über «Freigabe» erreichst du den ganzen Satz, die Quellen, den Versionsvergleich sowie JSON-Import und
          -Export. Die Vorschau verwendet den gespeicherten Entwurf, sofern vorhanden.
        </p>
        <div className={s.scroll}>
          {list?.map((a) => (
            <div key={a.id} className={s.rule}>
              <button
                className={s.link}
                onClick={() => go("quality", { view: "all", id: a.id, sort: "index" })}
              >
                {a.year} · {a.code} · {a.title}
              </button>
              <small>
                {a.size} Fragen · {a.active ? "aktiv" : "inaktiv"}
                {a.pending ? " · Entwurf" : ""}
                {a.legacy ? " · Bestandsschutz" : ""}
              </small>
              <div className={s.line}>
                <button className={s.link} disabled={busy} onClick={() => void open(a.id, true)}>
                  Quizvorschau
                </button>
                <button className={s.soft} disabled={busy} onClick={() => void open(a.id)}>
                  Freigabe
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
