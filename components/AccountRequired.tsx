"use client";

import "./psychology/theme.css";
import brand from "./AtlasBrand.module.css";

import { ActionLabel } from "@/components/ui/Pending";
import Image from "next/image";
import { AtlasLogo } from "./ChristmasDecorations";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import auth from "./AccountEntry.module.css";
import { AtlasIcon } from "@/components/AtlasIcon";
import {
  resendSignupConfirmation,
  signInWithPassword,
  signUpWithPassword
} from "@/lib/cloudProgress";
import { OAUTH_PROVIDERS, signInWithOAuthProvider } from "@/lib/supabaseOAuth";
import {
  shouldRememberSession
} from "@/lib/supabaseClient";

type Mode = "signin" | "signup" | "check-email";

export default function AccountRequired({ psychology = false }: { psychology?: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const requestedFocus = useRef(false);
  const [mode, setMode] = useState<Mode>("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => setRemember(shouldRememberSession()), []);

  useEffect(() => {
    if (requestedFocus.current) {
      headingRef.current?.focus();
      requestedFocus.current = false;
    }
  }, [mode]);

  function showMode(next: Mode) {
    if (next === mode) return;
    if (busy && next !== "check-email") return;
    setShowPassword(false);
    setUnconfirmed(false);
    setPassword("");
    requestedFocus.current = true;
    setMode(next);
    setStatus("");
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setStatus("");
    setUnconfirmed(false);
    try {
      await action();
    } catch (error) {
      setUnconfirmed(error instanceof Error && /email not confirmed/i.test(error.message));
      setStatus(friendlyAuthError(error, psychology));
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    await run(async () => {
      await resendSignupConfirmation(email.trim());
      setStatus("Falls diese Adresse noch bestätigt werden muss, erhältst du einen neuen Link.");
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (mode === "signup") {
        const result = await signUpWithPassword(email.trim(), password, name.trim(), remember, psychology);
        if (result.requiresEmailConfirmation) {
          showMode("check-email");
          return;
        }
        return;
      }

      // saveSession opens the account gate. The newly mounted shell owns
      // the initial progress check, shared with direct quiz entry.
      await signInWithPassword(email.trim(), password, remember);
    });
  }

  return (
    <main data-atlas-psychology={psychology || undefined} className={`account-gate ${auth.page}`}>
      <section className="account-gate-card" aria-labelledby="account-gate-title">
        <div className="account-gate-brand">
          <span className="account-gate-logo"><AtlasLogo size={58} priority psychology={psychology} /></span>
          <div><strong>ATLAS</strong><small className={psychology ? brand.label : undefined}>{psychology ? "Psychologie" : "Humanmedizin · Bern"}</small></div>
        </div>

        {mode === "check-email" ? (
          <div className={auth.confirm}>
            <h1 id="account-gate-title" ref={headingRef} tabIndex={-1}>Prüfe dein Postfach</h1>
            <p>Öffne den Bestätigungslink, den wir an <strong>{email.trim()}</strong> geschickt haben.{" "}{psychology ? "Danach gelangst du direkt zu ATLAS Psychologie." : "Danach kannst du dein Studienjahr auswählen."}</p>
            <button className="btn-primary" onClick={() => showMode("signin")} type="button">Zur Anmeldung</button>
            <button aria-busy={busy} className="auth-text-button" disabled={busy} onClick={() => void resendConfirmation()} type="button">
              <ActionLabel busy={busy}>Bestätigungslink erneut senden</ActionLabel>
            </button>
            <button className="auth-text-button" onClick={() => showMode("signup")} type="button">E-Mail-Adresse korrigieren</button>
            {status && <p className="account-status" role="status">{status}</p>}
          </div>
        ) : (
          <>
            <div className={auth.heading}>
              <h1 id="account-gate-title" ref={headingRef} className="sr-only" tabIndex={-1}>{mode === "signup" ? "ATLAS-Konto erstellen" : "Bei ATLAS anmelden"}</h1>
              {mode === "signup" && <p>{psychology ? "Erstelle dein Konto für ATLAS Psychologie." : "Du kannst kostenlos starten. Dein Studienjahr wählst du nach der Anmeldung."}</p>}
            </div>
            <div className="auth-tabs" role="group" aria-label="Zugang">
              <button disabled={busy} aria-pressed={mode === "signin"} className={mode === "signin" ? "is-active" : ""} onClick={() => showMode("signin")} type="button">Anmelden</button>
              <button disabled={busy} aria-pressed={mode === "signup"} className={mode === "signup" ? "is-active" : ""} onClick={() => showMode("signup")} type="button">Registrieren</button>
            </div>
            {!psychology && <><div className="auth-provider-grid">
              {OAUTH_PROVIDERS.map((provider) => (
                <button className="auth-provider-button" disabled={busy} key={provider.provider} onClick={() => void run(() => signInWithOAuthProvider(provider.provider, remember))} type="button">
                  <span><Image alt="" src="/google-sign-in-mark.png" width={20} height={20} /></span>
                  <strong>Mit {provider.label} fortfahren</strong>
                </button>
              ))}
            </div>
            <div className="auth-divider"><span>oder mit E-Mail</span></div></>}

            <form className="auth-form account-gate-form" onSubmit={submit}>
              {mode === "signup" && <label><span>Name</span><input className="input" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Vorname Nachname" required /></label>}
              <label><span>E-Mail</span><input className="input" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required /></label>
              <div className={auth.password}>
                <div>
                  <label htmlFor="atlas-password">Passwort</label>
                  {mode === "signin" && <Link prefetch={false} href="/auth/reset-password">Passwort vergessen?</Link>}
                </div>
                <div>
                  <input id="atlas-password" className="input" type={showPassword ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Passwort" required />
                  <button type="button" onClick={() => setShowPassword(value => !value)}
                    aria-label={showPassword ? "Passwort verbergen" : "Passwort anzeigen"}>
                    {showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}
                  </button>
                </div>
              </div>
              <label className="auth-remember-row">
                <input checked={remember} onChange={(event) => setRemember(event.target.checked)} type="checkbox" />
                <span aria-hidden="true" className="auth-checkbox">
                  {remember && <AtlasIcon name="check" size={14} />}
                </span>
                <span className="auth-remember-copy">
                  <strong>Auf diesem Gerät angemeldet bleiben</strong>
                </span>
              </label>
              <p className="auth-legal">
                Mit der Kontoerstellung{!psychology && ", auch über Google,"} akzeptierst du die{" "}
                <a href="/nutzungsbedingungen" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a>.{" "}
                <a href="/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutz</a>
              </p>
              {status && <p className="account-status" role="status">{status}</p>}
              {unconfirmed && <button className="auth-text-button" disabled={busy || !email.trim()} onClick={() => void resendConfirmation()} type="button">Bestätigungslink erneut senden</button>}
              <button aria-busy={busy} className="btn-primary auth-submit" disabled={busy} type="submit"><ActionLabel busy={busy}>{mode === "signup" ? "Konto erstellen" : "Anmelden"}</ActionLabel></button>
            </form>
          </>
        )}
        <footer>
          {psychology || mode === "check-email" ? <><a href="/datenschutz">Datenschutz</a><span>·</span><a href="/nutzungsbedingungen">Nutzungsbedingungen</a></>
            : <Link prefetch={false} href="/downloads/anki">Anki-Stapel ohne Anmeldung ansehen</Link>}
        </footer>
      </section>
    </main>
  );
}

function friendlyAuthError(error: unknown, psychology = false): string {
  const message = error instanceof Error ? error.message : "Anmeldung fehlgeschlagen.";
  const normalized = message.toLowerCase();
  if (error instanceof TypeError || /failed to fetch|networkerror|load failed|timeout|aborted/.test(normalized))
    return "Die Verbindung ist unterbrochen. Prüfe dein Netz und versuche es erneut.";
  if (normalized.includes("invalid login credentials")) return psychology ? "Prüfe E-Mail-Adresse und Passwort." : "Prüfe E-Mail-Adresse und Passwort. Für ein Google-Konto wähle «Mit Google fortfahren».";
  if (normalized.includes("already registered")) return "Für diese E-Mail existiert bereits ein Account.";
  if (normalized.includes("email not confirmed")) return "Bitte bestätige zuerst deine E-Mail-Adresse.";
  if (normalized.includes("password") && normalized.includes("weak")) return "Bitte wähle ein längeres Passwort.";
  return message;
}
