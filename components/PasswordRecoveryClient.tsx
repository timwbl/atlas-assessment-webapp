"use client";

import { ActionLabel, Pending } from "@/components/ui/Pending";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AtlasLogo } from "./ChristmasDecorations";
import {
  authRequest,
  getPublicSiteUrl,
  SupabaseRequestError,
  type AuthSessionResponse
} from "@/lib/supabaseClient";

type Phase = "loading" | "request" | "sent" | "password" | "success";
const RECOVERY_PATH = "/auth/reset-password";

export function PasswordRecoveryClient() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const initialized = useRef(false);
  const tokenHash = useRef<string | null>(null);
  const recoveryToken = useRef<string | null>(null);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    // In new mails the token stays in the fragment until the user submits
    // a password. Retain support for links sent before this template change.
    if (hash.get("type") === "recovery") {
      tokenHash.current = hash.get("token_hash");
      recoveryToken.current = hash.get("access_token");
    } else if (query.get("type") === "recovery") {
      tokenHash.current = query.get("token_hash");
    }
    if (window.location.hash || window.location.search) {
      window.history.replaceState(window.history.state, "", RECOVERY_PATH);
    }
    if (tokenHash.current || recoveryToken.current) {
      setPhase("password");
      return;
    }
    if (query.has("error") || hash.has("error")) {
      setStatus("Dieser Link ist ungültig oder abgelaufen. Fordere einen neuen an.");
    }
    setPhase("request");
  }, []);

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("");
    try {
      const redirectTo = `${getPublicSiteUrl()}${RECOVERY_PATH}`;
      await authRequest(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
        method: "POST",
        body: JSON.stringify({ email: email.trim() })
      });
      setPhase("sent");
    } catch (error) {
      setStatus(error instanceof SupabaseRequestError && error.status === 429
        ? "Bitte warte kurz, bevor du einen neuen Link anforderst."
        : "Der Link konnte gerade nicht angefordert werden. Versuche es in ein paar Minuten erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (password !== confirmation) {
      setStatus("Die beiden Passwörter stimmen nicht überein.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      if (tokenHash.current) {
        const session = await authRequest<AuthSessionResponse>("verify", {
          method: "POST",
          body: JSON.stringify({ token_hash: tokenHash.current, type: "recovery" })
        });
        tokenHash.current = null;
        recoveryToken.current = session.access_token;
      }
      if (!recoveryToken.current) throw new SupabaseRequestError("Recovery link missing", 401);
      await authRequest("user", {
        method: "PUT",
        body: JSON.stringify({ password })
      }, recoveryToken.current);
      recoveryToken.current = null;
      setPassword("");
      setConfirmation("");
      setPhase("success");
    } catch (error) {
      if (error instanceof SupabaseRequestError && [401, 403, 410].includes(error.status)) {
        tokenHash.current = null;
        recoveryToken.current = null;
        setPassword("");
        setConfirmation("");
        setPhase("request");
        setStatus("Dieser Link ist ungültig oder abgelaufen. Fordere einen neuen an.");
      } else if (error instanceof SupabaseRequestError && /different|same|weak|characters/i.test(error.message)) {
        setStatus("Wähle ein neues, stärkeres Passwort.");
      } else {
        setStatus("Das Passwort konnte gerade nicht gespeichert werden. Versuche es erneut oder fordere einen neuen Link an.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="account-gate">
      <section className="account-gate-card" aria-labelledby="recovery-title">
        <div className="account-gate-brand">
          <span className="account-gate-logo"><AtlasLogo size={58} /></span>
          <div><strong>ATLAS</strong><small>Kontozugang</small></div>
        </div>
        <div className="account-gate-heading">
          <h1 id="recovery-title">{phase === "password" ? "Neues Passwort setzen" : phase === "success" ? "Passwort gespeichert" : "Passwort zurücksetzen"}</h1>
          {phase === "request" && <p>Verwende die E-Mail-Adresse deines bestehenden ATLAS-Kontos.</p>}
          {phase === "sent" && <p>Falls die Adresse bei ATLAS registriert ist, erhältst du einen Link. Prüfe auch den Spam-Ordner.</p>}
          {phase === "success" && <p>Du kannst dich mit deinem neuen Passwort anmelden.</p>}
        </div>
        {phase === "loading" && <Pending shape="list" layout="compact" label="Kontozugang prüfen" />}
        {phase === "request" && (
          <form className="auth-form account-gate-form" onSubmit={requestLink}>
            <label><span>E-Mail</span><input className="input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <button aria-busy={busy} className="btn-primary" disabled={busy} type="submit"><ActionLabel busy={busy}>Link anfordern</ActionLabel></button>
          </form>
        )}
        {phase === "password" && (
          <form className="auth-form account-gate-form" onSubmit={updatePassword}>
            <label><span>Neues Passwort</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
            <label><span>Passwort wiederholen</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>
            <button aria-busy={busy} className="btn-primary" disabled={busy} type="submit"><ActionLabel busy={busy}>Passwort speichern</ActionLabel></button>
          </form>
        )}
        {status && <p className="account-status" role="status">{status}</p>}
        <footer><Link href="/">Zur Anmeldung</Link></footer>
      </section>
    </main>
  );
}
