"use client";

import { ActionLabel } from "@/components/ui/Pending";
import { versionHeaders } from "@/lib/roundContent";

import { useEffect, useState } from "react";
import {
  AUTH_SESSION_CHANGED_EVENT,
  ensureSession,
  getStoredSession
} from "@/lib/supabaseClient";
import type { Assessment, QuizAttempt } from "@/lib/types";

type Props = {
  assessment: Assessment;
  attempt: QuizAttempt;
};

type ExportKind = "review" | "solutions";

export function CompletedAssessmentPdfExport({ assessment, attempt }: Props) {
  const [loggedIn, setLoggedIn] = useState(false);
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    function update() {
      setLoggedIn(!!getStoredSession());
    }
    update();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  async function download(kind: ExportKind) {
    if (busy) return;
    const owner = getStoredSession()?.user.id;
    setStarted(false);
    setBusy(kind);
    setError("");
    try {
      const session = await ensureSession();
      if (!session?.access_token || session.user.id !== owner) {
        setError("Bitte melde dich erneut an und öffne die Auswertung nochmals.");
        return;
      }

      const endpoint = kind === "review"
        ? `/api/assessments/${encodeURIComponent(assessment.id)}/export/review-pdf`
        : `/api/assessments/${encodeURIComponent(assessment.id)}/export/solutions-pdf`;
      const response = await fetch(endpoint, {
        method: kind === "review" ? "POST" : "GET",
        signal: AbortSignal.timeout(60_000),
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          ...versionHeaders(attempt),
          ...(kind === "review" ? { "Content-Type": "application/json" } : {})
        },
        ...(kind === "review" ? { body: JSON.stringify({ attempt }) } : {})
      });

      if (!response.ok) {
        setError(response.status === 401 ? "Bitte melde dich erneut an." :
          response.status === 403 ? "Für diesen PDF-Export fehlt dir die Freigabe." :
          response.status === 404 ? "Diese Übung ist nicht mehr verfügbar." :
          "Das PDF konnte nicht erstellt werden. Versuche es erneut.");
        return;
      }

      const blob = await response.blob();
      const valid = blob.type.split(";")[0] === "application/pdf" &&
        await blob.slice(0, 5).text() === "%PDF-" && (await blob.slice(-128).text()).trimEnd().endsWith("%%EOF");
      if (!valid) {
        setError("Das PDF ist unvollständig. Starte den Download erneut.");
        return;
      }
      if (getStoredSession()?.user.id !== owner) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = kind === "review"
        ? `atlas-review_${slug(assessment.title)}_${attempt.completedAt.slice(0, 10)}.pdf`
        : `atlas-loesungen_${slug(assessment.title)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStarted(true);
    } catch {
      setError("Der Download wurde unterbrochen. Prüfe die Verbindung und versuche es erneut.");
    } finally {
      setBusy(null);
    }
  }

  if (!loggedIn) {
    return (
      <div className="review-export-locked">
        Melde dich an, um die Auswertung als PDF zu laden.
      </div>
    );
  }

  return (
    <div className="review-export-actions">
      <button aria-busy={busy === "review"} className="btn-primary" disabled={!!busy} onClick={() => void download("review")}>
        <ActionLabel busy={busy === "review"}>Auswertung als PDF</ActionLabel>
      </button>
      <button aria-busy={busy === "solutions"} className="btn-secondary" disabled={!!busy} onClick={() => void download("solutions")}>
        <ActionLabel busy={busy === "solutions"}>{attempt.total < assessment.questions.length
          ? "Alle Kataloglösungen als PDF" : "Lösungen als PDF"}</ActionLabel>
      </button>
      <div className="w-full text-sm" aria-live="polite" aria-atomic="true" style={{minHeight: "1.5em"}}>
        {error ? <p role="alert" className="review-export-error">{error}</p> :
          started ? "PDF-Download gestartet." : null}
      </div>
    </div>
  );
}

function slug(value: string): string {
  return String(value || "assessment")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    || "assessment";
}
