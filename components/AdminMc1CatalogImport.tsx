"use client";

import { ActionLabel } from "@/components/ui/Pending";
import { useState } from "react";
import { ensureSession } from "@/lib/supabaseClient";
import { clearEkpSelfTest } from "@/lib/assessmentClient";

export function AdminAltfragenCatalogImport({ onImported }: { onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function upload() {
    if (!file||!confirm("Geschützten Erstimport aus "+file.name+" prüfen und gemäss Freigabestatus der Datei speichern? Bereits aktive Kataloge im Prüffall bearbeiten.")) return;
    setMessage("");
    setError("");
    setSaving(true);
    try {
      const session = await ensureSession();
      if (!session) throw new Error("Bitte melde dich mit deinem Admin-Konto an.");
      const response = await fetch("/api/altfragen/kataloge", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: file,
      });
      const payload = await response.json().catch(() => null) as {
        error?: string; catalogCount?: number; questionCount?: number; draft?: boolean;
      } | null;
      if (!response.ok || !payload?.catalogCount) {
        throw new Error(payload?.error || "Der Import ist fehlgeschlagen.");
      }
      setMessage(payload.draft
        ? `EKP-Entwurf mit ${payload.questionCount} Fragen gespeichert.`
        : `${payload.catalogCount} ${payload.catalogCount === 1 ? "Katalog" : "Kataloge"} mit ${payload.questionCount} Fragen gespeichert.`);
      clearEkpSelfTest();
      onImported();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Der Import ist fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card admin-panel mb-4" aria-label="Altfragen importieren">
      <h2>Altfragen importieren</h2>
      <p>Die gemeinsame Ausgabe für das 1. Studienjahr und MC1 im 3. Fachsemester wird vor dem Speichern auf vollständige Einzelbegründungen geprüft. Bestehende EKP-Fassungen über den Prüffall aktualisieren. Aktive Selbsttestfragen erscheinen unter «Übungen» für alle angemeldeten Konten. Altprüfungsfragen und MC1 bleiben freigabepflichtig.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label>
          <span className="eyebrow">Katalogdatei</span>
          <input type="file" accept=".json,application/json" className="input mt-1"
            onChange={(event) => setFile(event.target.files?.[0] || null)} />
        </label>
        <button aria-busy={saving} className="btn-primary" type="button" disabled={!file || saving} onClick={() => void upload()}>
          <ActionLabel busy={saving}>Kataloge importieren</ActionLabel>
        </button>
      </div>
      {message && <p className="mt-2" role="status">{message}</p>}
      {error && <p className="mt-2 admin-alert admin-alert--error" role="alert">{error}</p>}
    </section>
  );
}
