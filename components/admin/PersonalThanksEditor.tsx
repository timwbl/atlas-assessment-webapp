"use client";

import { useState } from "react";
import { ensureSession, restRequest, SupabaseRequestError } from "@/lib/supabaseClient";
import type { AdminPerson } from "@/lib/adminInsights";
import styles from "../SupporterThanks.module.css";

export function PersonalThanksEditor({ person }: { person: AdminPerson }) {
  const [heading, setHeading] = useState(person.displayName ? `Danke, ${person.displayName.trim().split(/\s+/)[0]}!` : "Vielen Dank!");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"ready" | "saving" | "saved">("ready");
  const [error, setError] = useState("");
  if (!person.emailConfirmedAt || !person.email) return null;
  async function publish() {
    if (status !== "ready" || !heading.trim() || !body.trim()) return;
    setStatus("saving");
    setError("");
    try {
      const session = await ensureSession();
      if (!session) throw new Error();
      await restRequest("rpc/atlas_post_thanks", {
        method: "POST", cache: "no-store",
        body: JSON.stringify({ recipient: person.id, expected_email: person.email, heading: heading.trim(), message_body: body.trim() })
      }, session.access_token);
      setStatus("saved");
    } catch (reason) {
      setStatus("ready");
      setError(reason instanceof SupabaseRequestError && reason.status === 409
        ? "Für dieses Konto ist bereits ein Dankeschön hinterlegt."
        : "Nachricht konnte nicht hinterlegt werden. Prüfe das Konto und die Berechtigung.");
    }
  }
  return <details className={styles.editor}>
    <summary>Persönliches Dankeschön</summary>
    {status === "saved" ? <p role="status">Im Profil von {person.email} hinterlegt.</p> :
      <form onSubmit={event => { event.preventDefault(); void publish(); }}>
        <p>Nur für {person.email} beim Öffnen von «Mein Profil». Nach dem Schliessen wird die Nachricht gelöscht. Es wird keine E-Mail versendet.</p>
        <input className="input" aria-label="Titel" maxLength={100} required value={heading} onChange={event => setHeading(event.target.value)} />
        <textarea className="input" aria-label="Dankestext" placeholder="Persönliche Nachricht" required maxLength={1600} value={body} onChange={event => setBody(event.target.value)} />
        <p>Herzliche Grüsse<br /><strong>Tim Weibel</strong></p>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={status !== "ready" || !body.trim() || !heading.trim()} className="btn-secondary">Im Profil anzeigen</button>
      </form>}
  </details>;
}
