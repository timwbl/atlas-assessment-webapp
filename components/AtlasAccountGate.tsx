"use client";

import Image from "next/image";
import { ATLAS_LOGO_SRC } from "@/lib/brandAssets";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { AtlasTabIntro, useTabIntro } from "./AtlasTabIntro";
import { AtlasIcon } from "@/components/AtlasIcon";
import {
  cloudSyncAvailable,
  getCurrentUser,
  resendSignupConfirmation,
  signInWithPassword,
  signUpWithPassword,
  syncAllProgress
} from "@/lib/cloudProgress";
import { OAUTH_PROVIDERS, signInWithOAuthProvider } from "@/lib/supabaseOAuth";
import {
  AUTH_SESSION_CHANGED_EVENT,
  getStoredSession,
  shouldRememberSession,
  type CloudUser
} from "@/lib/supabaseClient";

type Mode = "welcome" | "signin" | "signup" | "check-email";

const PUBLIC_PATHS = [
  "/auth/callback",
  "/auth/confirm",
  "/auth/reset-password",
  "/datenschutz",
  "/nutzungsbedingungen",
  "/maintenance",
  "/admin"
];

export function AtlasAccountGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isPublicPath = pathname === "/downloads/anki" || PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const [checked, setChecked] = useState(false);
  const [user, setUser] = useState<CloudUser | null>(null);

  useEffect(() => {
    if (isPublicPath) {
      setChecked(true);
      return;
    }

    let active = true;
    async function checkSession() {
      const storedUser = getStoredSession()?.user || null;
      if (storedUser && active) {
        setUser(storedUser);
        setChecked(true);
      }
      const currentUser = cloudSyncAvailable() ? await getCurrentUser() : null;
      if (!active) return;
      // Keep a cached, still stored session during temporary network failures.
      // Invalid Supabase sessions are removed by getCurrentUser itself.
      setUser(currentUser || getStoredSession()?.user || null);
      setChecked(true);
    }
    void checkSession();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, checkSession);
    return () => {
      active = false;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, checkSession);
    };
  }, [isPublicPath]);

  const guestIntro = useTabIntro(pathname, checked && !user && !isPublicPath);
  if (isPublicPath) return children;
  if (!checked) return <AccountGateLoading />;
  if (!user) return <>
    <AccountRequired onAuthenticated={setUser} />
    {guestIntro.active && <AtlasTabIntro dismiss={guestIntro.dismiss} />}
  </>;
  return children;
}

function AccountGateLoading() {
  return (
    <main className="account-gate account-gate--loading" aria-label="Anmeldung wird geprüft">
      <div className="account-gate-spinner">
        <AtlasIcon name="loaderCircle" size={92} nonScalingStroke />
        <Image alt="" height={64} src="/atlas-loader-logo.svg" width={64} priority />
      </div>
      <p>Anmeldung wird geprüft …</p>
    </main>
  );
}

function AccountRequired({ onAuthenticated }: { onAuthenticated: (user: CloudUser) => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const requestedFocus = useRef(false);
  const [mode, setMode] = useState<Mode>("welcome");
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
    requestedFocus.current = true;
    setMode(next);
    setStatus("");
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try {
      await action();
    } catch (error) {
      setStatus(friendlyAuthError(error));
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
        const result = await signUpWithPassword(email.trim(), password, name.trim(), remember);
        if (result.requiresEmailConfirmation) {
          showMode("check-email");
          return;
        }
        if (result.user) {
          await syncAllProgress().catch(() => undefined);
          onAuthenticated(result.user);
        }
        return;
      }

      const signedInUser = await signInWithPassword(email.trim(), password, remember);
      await syncAllProgress().catch(() => undefined);
      onAuthenticated(signedInUser);
    });
  }

  return (
    <main className="account-gate">
      <section className="account-gate-card" aria-labelledby="account-gate-title">
        <div className="account-gate-brand">
          <span className="account-gate-logo"><Image alt="ATLAS" height={58} src={ATLAS_LOGO_SRC} unoptimized width={58} priority /></span>
          <div><strong>ATLAS</strong><small>Lernen für die Uni</small></div>
        </div>

        {mode === "welcome" ? (
          <div className="account-gate-welcome">
            <h1 id="account-gate-title" ref={headingRef} tabIndex={-1}>Willkommen bei ATLAS</h1>
            <p>Hier findest du Übungsfragen, Zusammenfassungen und weitere Unterlagen für das Studium.</p>
            <div className="account-gate-benefits" aria-label="Inhalte in ATLAS">
              <div><span><AtlasIcon name="check" size={14} /></span><strong>Übungsfragen und Schnellquiz nach Block</strong></div>
              <div><span><AtlasIcon name="check" size={14} /></span><strong>Zusammenfassungen und Downloads</strong></div>
              <div><span><AtlasIcon name="check" size={14} /></span><strong>Altfragen nach persönlicher Freigabe</strong></div>
            </div>
            <button className="btn-primary account-gate-main-action" onClick={() => showMode("signup")} type="button">Account erstellen</button>
            <button className="btn-secondary account-gate-main-action" onClick={() => showMode("signin")} type="button">Anmelden</button>
            <Link className="auth-text-button mt-3 inline-block" href="/downloads/anki">Anki-Stapel ohne Anmeldung herunterladen</Link>
          </div>
        ) : mode === "check-email" ? (
          <div className="account-gate-confirmation">
            <h1 id="account-gate-title" ref={headingRef} tabIndex={-1}>Bestätige deine E-Mail</h1>
            <p>Wir haben einen Bestätigungslink an <strong>{email.trim()}</strong> gesendet. Danach kannst du ATLAS vollständig nutzen.</p>
            <button className="btn-primary" disabled={busy} onClick={() => void resendConfirmation()} type="button">
              {busy ? "Wird gesendet …" : "Bestätigung erneut senden"}
            </button>
            <button className="auth-text-button" onClick={() => showMode("signin")} type="button">Zur Anmeldung</button>
            {status && <p className="account-status" role="status">{status}</p>}
          </div>
        ) : (
          <>
            <div className="account-gate-heading">
              <h1 id="account-gate-title" ref={headingRef} tabIndex={-1}>{mode === "signin" ? "Willkommen zurück" : "Dein ATLAS Account"}</h1>
              <p>{mode === "signin" ? "Melde dich an, um mit deinem Lernfortschritt weiterzumachen." : "Erstelle ein Konto, damit dein Fortschritt sicher deinem Profil zugeordnet wird."}</p>
            </div>

            <button className="account-gate-back" onClick={() => showMode("welcome")} type="button">
              <AtlasIcon name="arrowLeft" size={15} />
              Zurück
            </button>

            <div className="auth-tabs" role="group" aria-label="Account-Aktion">
              <button aria-pressed={mode === "signin"} className={mode === "signin" ? "is-active" : ""} onClick={() => showMode("signin")} type="button">Anmelden</button>
              <button aria-pressed={mode === "signup"} className={mode === "signup" ? "is-active" : ""} onClick={() => showMode("signup")} type="button">Registrieren</button>
            </div>

            <p className="auth-legal">
              Mit der Kontoerstellung, auch über Google, akzeptierst du die{" "}
              <a href="/nutzungsbedingungen" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a>.{" "}
              <a href="/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutz</a>
            </p>
            <div className="auth-provider-grid">
              {OAUTH_PROVIDERS.map((provider) => (
                <button className="auth-provider-button" disabled={busy} key={provider.provider} onClick={() => void run(() => signInWithOAuthProvider(provider.provider, remember))} type="button">
                  <span><Image alt="" src="/google-sign-in-mark.png" width={20} height={20} /></span>
                  <strong>Mit {provider.label} fortfahren</strong>
                </button>
              ))}
            </div>
            <div className="auth-divider"><span>oder mit E-Mail</span></div>

            <form className="auth-form account-gate-form" onSubmit={submit}>
              {mode === "signup" && <label><span>Name</span><input className="input" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Vorname Nachname" required /></label>}
              <label><span>E-Mail</span><input className="input" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required /></label>
              <label><span>Passwort</span><input className="input" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Passwort" required /></label>
              <label className="auth-remember-row">
                <input checked={remember} onChange={(event) => setRemember(event.target.checked)} type="checkbox" />
                <span aria-hidden="true" className="auth-checkbox">
                  {remember && <AtlasIcon name="check" size={14} />}
                </span>
                <span className="auth-remember-copy">
                  <strong>Eingeloggt bleiben</strong>
                  <small>Auf diesem Gerät angemeldet bleiben.</small>
                </span>
              </label>
              <button className="btn-primary auth-submit" disabled={busy || !email.trim() || !password || (mode === "signup" && !name.trim())} type="submit">{busy ? "Bitte warten …" : mode === "signup" ? "Account erstellen" : "Anmelden"}</button>
              {mode === "signin" && (
                <>
                  <Link className="auth-text-button" href="/auth/reset-password">Passwort vergessen?</Link>
                  <button className="auth-text-button" disabled={busy || !email.trim()} onClick={() => void resendConfirmation()} type="button">Bestätigungsmail erneut senden</button>
                </>
              )}
              {status && <p className="account-status" role="status">{status}</p>}
            </form>
          </>
        )}

        <footer><a href="/datenschutz">Datenschutz</a><span>·</span><a href="/nutzungsbedingungen">Nutzungsbedingungen</a></footer>
      </section>
    </main>
  );
}

function friendlyAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Anmeldung fehlgeschlagen.";
  const normalized = message.toLowerCase();
  if (normalized.includes("invalid login credentials")) return "Prüfe die beim Registrieren verwendete E-Mail-Adresse. Wenn du dich mit Google registriert hast, wähle «Mit Google fortfahren». Über «Passwort vergessen?» kannst du ein Passwort setzen.";
  if (normalized.includes("already registered")) return "Für diese E-Mail existiert bereits ein Account.";
  if (normalized.includes("email not confirmed")) return "Bitte bestätige zuerst deine E-Mail-Adresse.";
  if (normalized.includes("password") && normalized.includes("weak")) return "Bitte wähle ein längeres Passwort.";
  return message;
}
