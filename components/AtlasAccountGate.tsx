"use client";

import Image from "next/image";
import { AtlasLogo } from "./ChristmasDecorations";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { AtlasTabIntro, useTabIntro } from "./AtlasTabIntro";
import { Eye, EyeOff } from "lucide-react";
import auth from "./AccountEntry.module.css";
import { AtlasIcon } from "@/components/AtlasIcon";
import { HOME_SUMMARY } from "@/lib/publicHome";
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

type Mode = "signin" | "signup" | "check-email";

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
  if (!checked || (!user && !guestIntro.resolved)) return <AccountGateLoading home={pathname === "/"} />;
  if (!user) return <>
    <AccountRequired onAuthenticated={setUser} />
    {guestIntro.active && <AtlasTabIntro dismiss={guestIntro.dismiss} />}
  </>;
  return children;
}

function AccountGateLoading({ home }: { home: boolean }) {
  return (
    <main className="account-gate account-gate--loading">
      <div className="account-gate-spinner">
        <AtlasIcon name="loaderCircle" size={92} nonScalingStroke />
        <Image alt="" height={64} src="/atlas-loader-logo.svg" width={64} priority />
      </div>
      {home && <div className={auth.introduction}>
        <h1>ATLAS</h1>
        <p>{HOME_SUMMARY}</p>
      </div>}
      <p role="status">Anmeldung wird geprüft …</p>
    </main>
  );
}

function AccountRequired({ onAuthenticated }: { onAuthenticated: (user: CloudUser) => void }) {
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
    <main className={`account-gate ${auth.page}`}>
      <section className="account-gate-card" aria-labelledby="account-gate-title">
        <div className="account-gate-brand">
          <span className="account-gate-logo"><AtlasLogo size={58} alt="ATLAS" priority /></span>
          <div><strong>ATLAS</strong><small>Humanmedizin · Bern</small></div>
        </div>

        {mode === "check-email" ? (
          <div className={auth.confirm}>
            <h1 id="account-gate-title" ref={headingRef} tabIndex={-1}>Prüfe dein Postfach</h1>
            <p>Öffne den Bestätigungslink, den wir an <strong>{email.trim()}</strong> geschickt haben. Danach kannst du dein Studienjahr auswählen.</p>
            <button className="btn-primary" onClick={() => showMode("signin")} type="button">Zur Anmeldung</button>
            <button className="auth-text-button" disabled={busy} onClick={() => void resendConfirmation()} type="button">
              {busy ? "Wird gesendet …" : "Bestätigungslink erneut senden"}
            </button>
            <button className="auth-text-button" onClick={() => showMode("signup")} type="button">E-Mail-Adresse korrigieren</button>
            {status && <p className="account-status" role="status">{status}</p>}
          </div>
        ) : (
          <>
            <div className={auth.heading}>
              <h1 id="account-gate-title" ref={headingRef} tabIndex={-1}>{mode === "signup" ? "Konto erstellen" : "Willkommen bei ATLAS"}</h1>
              <p>{mode === "signup" ? "Wähle nach der Anmeldung dein Studienjahr. Du kannst kostenlos starten." : HOME_SUMMARY}</p>
            </div>
            <div className="auth-tabs" role="group" aria-label="Zugang">
              <button disabled={busy} aria-pressed={mode === "signin"} className={mode === "signin" ? "is-active" : ""} onClick={() => showMode("signin")} type="button">Anmelden</button>
              <button disabled={busy} aria-pressed={mode === "signup"} className={mode === "signup" ? "is-active" : ""} onClick={() => showMode("signup")} type="button">Registrieren</button>
            </div>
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
              <div className={auth.password}>
                <div>
                  <label htmlFor="atlas-password">Passwort</label>
                  {mode === "signin" && <Link href="/auth/reset-password">Passwort vergessen?</Link>}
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
                Mit der Kontoerstellung, auch über Google, akzeptierst du die{" "}
                <a href="/nutzungsbedingungen" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a>.{" "}
                <a href="/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutz</a>
              </p>
              {status && <p className="account-status" role="status">{status}</p>}
              {unconfirmed && <button className="auth-text-button" disabled={busy || !email.trim()} onClick={() => void resendConfirmation()} type="button">Bestätigungslink erneut senden</button>}
              <button className="btn-primary auth-submit" disabled={busy} type="submit">{busy ? "Bitte warten …" : mode === "signup" ? "Konto erstellen" : "Anmelden"}</button>
            </form>
          </>
        )}
        <footer>
          {mode === "check-email" ? <><a href="/datenschutz">Datenschutz</a><span>·</span><a href="/nutzungsbedingungen">Nutzungsbedingungen</a></>
            : <Link href="/downloads/anki">Anki-Stapel ohne Anmeldung ansehen</Link>}
        </footer>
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
