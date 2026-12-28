"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import { useCallback, useEffect, useState } from "react";
import { ensureSession } from "@/lib/supabaseClient";
import { reportReasons, type QuestionReport } from "@/lib/questionReports";
import { loadAssessmentById } from "@/lib/assessmentClient";
import type { AssessmentQuestion } from "@/lib/types";
import { AtlasDialog } from "./ui/AtlasDialog";
import { QuestionExplanationPanel } from "./QuestionExplanationPanel";
import { QuestionImages } from "./QuestionImages";

async function reports(method: "GET" | "POST" | "PATCH", body?: unknown, psychology=false) {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte erneut anmelden.");
  const result = await fetch(psychology ? "/api/question-reports?area=psychology" : "/api/question-reports", {
    method, cache: "no-store",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const value = await result.json();
  if (!result.ok) throw new Error(value.error || "Bitte erneut versuchen.");
  return value;
}

export function ReportQuestion({ assessmentId, questionId,options,sourceVersion }: { assessmentId: string; questionId: string; sourceVersion?:string; options?:AssessmentQuestion["options"] }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className="learn-link" onClick={() => setVisible(true)}>
        {sent ? "Meldung gesendet" : "Frage melden"}
      </button>
      {visible && <AtlasDialog className="learn-dialog" label="Frage melden" onDismiss={() => setVisible(false)}>
        {(dismiss) => <form className="grid gap-4" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setBusy(true);
          setError("");
          try {
            await reports("POST", { assessmentId, questionId, sourceVersion, reason: form.get("reason"), note: form.get("note"),optionId:form.get("option") },assessmentId.startsWith("psy_"));
            setSent(true);
            dismiss();
          } catch (e) { setError(e instanceof Error ? e.message : "Senden fehlgeschlagen."); }
          finally { setBusy(false); }
        }}>
          <h2>Frage melden</h2>
          <label>Was ist dir aufgefallen?
            <select className="input mt-2" name="reason" required defaultValue="">
              <option disabled value="">Grund wählen</option>
              {reportReasons.map((label) => <option key={label}>{label}</option>)}
            </select>
          </label>
          {options?.length&&<label>Betroffene Antwort (optional)
            <select className="input mt-2" name="option" defaultValue=""><option value="">Ganze Frage</option>
              {options.map((o,i)=><option key={o.originalId||o.id} value={o.originalId||o.id}>{o.displayId||String.fromCharCode(65+i)} · {o.text.slice(0,72)}</option>)}
            </select>
          </label>}
          <label>Hinweis an die Redaktion (optional)
            <textarea name="note" rows={3} maxLength={600} className="input mt-2" placeholder="Bitte keine persönlichen Daten eingeben." />
          </label>
          <p className="text-sm text-[var(--muted)]">Nur die Redaktion sieht diese Meldung. Eine neue Meldung zur selben Frage ersetzt deine bisherige.</p>
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button aria-busy={busy} className="btn-primary" type="submit" disabled={busy}><ActionLabel busy={busy}>Meldung senden</ActionLabel></button>
            <button className="btn-secondary" type="button" onClick={dismiss}>Abbrechen</button>
          </div>
        </form>}
      </AtlasDialog>}
    </>
  );
}

export function AdminReports({openPsychology}:{openPsychology?:(id:string)=>Promise<AssessmentQuestion[]>}={}) {
  const [items, setItems] = useState<QuestionReport[]>([]);
  const [resolved, setResolved] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<AssessmentQuestion | null>(null);
  const psychology=!!openPsychology;
  const refresh=useCallback(async () => {
    setBusy(true);
    setError("");
    try { setItems((await reports("GET",undefined,psychology)).reports); }
    catch (e) { setError(e instanceof Error ? e.message : "Laden fehlgeschlagen."); }
    finally { setBusy(false); }
  },[psychology]);
  useEffect(() => { void refresh(); }, [refresh]);
  const filtered = items.filter((item) => item.resolved === resolved);
  async function handle(item: QuestionReport, open: boolean) {
    setError("");
    setBusy(true);
    try {
      if (open) {
        const assessment = openPsychology ? {questions: await openPsychology(item.assessmentId)} : await loadAssessmentById(item.assessmentId);
        const q = assessment?.questions.find((q) => q.id === item.questionId);
        if (!q) throw new Error("Frage ist nicht mehr verfügbar.");
        setQuestion(q);
      } else {
        const { report } = await reports("PATCH", { id: item.id, updatedAt: item.updatedAt, resolved: !item.resolved },!!openPsychology);
        setItems((list) => list.map((row) => row.id === report.id ? report : row));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Bitte erneut versuchen."); }
    finally { setBusy(false); }
  }
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {[false, true].map((done) => <button className={resolved === done ? "btn-primary" : "btn-secondary"}
          key={String(done)} onClick={() => setResolved(done)}>{done ? "Erledigt" : "Offen"} · {items.filter((i) => i.resolved === done).length}</button>)}
        <button className="btn-secondary" onClick={refresh} disabled={busy}>Aktualisieren</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && !filtered.length && (busy ? <Pending shape="list" label="Meldungen laden"/> : <p>Keine Meldungen in dieser Ansicht.</p>)}
      {filtered.map((item) => <article key={item.id} className="card grid gap-3 p-5">
        <small>{item.title} · {item.questionId} · {new Date(item.updatedAt).toLocaleString("de-CH")}</small>
        <h3 className="font-bold">{item.reason}</h3>
        <p>{item.stem}</p>
        {item.note && <p className="whitespace-pre-wrap break-words">{item.note}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={busy} onClick={() => handle(item, true)}>Lösung prüfen</button>
          <button className="btn-primary" disabled={busy} onClick={() => handle(item, false)}>{resolved ? "Wieder öffnen" : "Als erledigt markieren"}</button>
        </div>
      </article>)}
      {question && <AtlasDialog className="learn-dialog" label="Frage prüfen" onDismiss={() => setQuestion(null)}>
        {(dismiss) => <div className="grid gap-3">
          <h2>{question.stem}</h2>
          <QuestionImages images={question.images} />
          {question.options.map((opt) => <p key={opt.id}>{opt.correct ? "✓" : "✗"} {opt.text}</p>)}
          <QuestionExplanationPanel question={question} />
          <button className="btn-secondary" onClick={dismiss}>Schliessen</button>
        </div>}
      </AtlasDialog>}
    </section>
  );
}
