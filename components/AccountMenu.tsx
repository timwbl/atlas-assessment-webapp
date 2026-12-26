"use client";

import { ActionLabel } from "@/components/ui/Pending";
import { SupporterBadge } from "./SupporterBadge";

import dynamic from "next/dynamic";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/legal";
import { AtlasLogo } from "./ChristmasDecorations";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEventHandler } from "react";
import {
  cloudSyncAvailable,
  getCurrentProfile,
  getCurrentUser,
  resendSignupConfirmation,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  syncAllProgress,
  updateCurrentProfileName,
  type CloudProfile
} from "@/lib/cloudProgress";
import { getProgressSnapshot } from "@/lib/progressStore";
import {
  clearOAuthClientSession,
  OAUTH_PROVIDERS,
  signInWithOAuthProvider,
  type AtlasOAuthProvider
} from "@/lib/supabaseOAuth";
import {
  getStoredSession,
  AUTH_SESSION_CHANGED_EVENT,
  shouldRememberSession,
  type CloudUser
} from "@/lib/supabaseClient";
import { semesterHeading } from "@/lib/studyProgram";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { AtlasIcon, type AtlasIconName } from "./AtlasIcon";

import { AtlasDialog } from "./ui/AtlasDialog";

const GoogleMark = dynamic(() => import("next/image"));

const NAME_KEY = "atlas-user-display-name";
const PROFILE_NAME_CHANGED_EVENT = "atlas-profile-name-changed";

type AuthMode = "signin" | "signup" | "name" | "check-email";

export function AccountMenu() {
  const { contentSettings: studySettings, isAdmin, profile: studyProfile, hydrated } = useUserStudyContext();
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointerEntry = useRef(false);
  const authOpeningInput = useRef<"pointer" | "keyboard">(undefined);
  const restoreAuthFocus = useRef(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const [compact, setCompact] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [profileChecked, setProfileChecked] = useState(false);
  const [name, setName] = useState("");
  const [authName, setAuthName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [profile, setProfile] = useState<CloudProfile | null>(null);
  const [status, setStatus] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(()=>{
    if(!hydrated)return;
    const active=getStoredSession()?.user || null;
    setUser(active);
    if (active && active.id===studyProfile?.id) {
      setProfile(studyProfile);
      setName(studyProfile.display_name || "");
      setProfileChecked(true);
    } else {
      setProfile(null);
      setProfileChecked(!active);
    }
  },[hydrated,studyProfile]);

  useEffect(() => {
    setName("");
    setRememberMe(shouldRememberSession());
    if (!cloudSyncAvailable()) setProfileChecked(true);

    function handleSessionChange() {
      setProfileChecked(false);
      setName("");
      setUser(getStoredSession()?.user || null);
      setProfile(null);
    }
    function handleProfileNameChange(event: Event) {
      const nextName = event instanceof CustomEvent && typeof event.detail === "string"
        ? event.detail
        : window.localStorage.getItem(NAME_KEY) || "";
      setName(nextName);
      setProfile(current => current ? { ...current, display_name: nextName } : current);
    }

    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChange);
    window.addEventListener(PROFILE_NAME_CHANGED_EVENT, handleProfileNameChange);
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChange);
      window.removeEventListener(PROFILE_NAME_CHANGED_EVENT, handleProfileNameChange);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useLayoutEffect(() => {
    if (!open || compact) return;
    popoverRef.current?.querySelector("button")?.focus({ preventScroll: true });

    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, compact]);

  useLayoutEffect(() => {
    if (!authOpen && restoreAuthFocus.current) {
      restoreAuthFocus.current = false;
      triggerRef.current?.focus({ preventScroll: true });
    } else if (authOpen && (authMode === "signup" || authMode === "name")) {
      nameInputRef.current?.focus({ preventScroll: true });
    }
  }, [authMode, authOpen]);

  useEffect(() => {
    if (!user || !profileChecked || profile?.display_name?.trim()) return;
    authOpeningInput.current = undefined;
    setAuthMode("name");
    setAuthName(name.trim());
    setAuthOpen(true);
    setOpen(false);
  }, [name, profile, profileChecked, user]);

  const displayName = profile?.display_name?.trim() || name.trim();
  const initials = displayName
    ? displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()
    : user?.email?.[0]?.toUpperCase() || "A";
  const supporter = !compact && profile?.id === user?.id && profile?.atlas_supporter === true;
  const requiresName = !!user && profileChecked && !profile?.display_name?.trim();
  const localProgressCount = open ? Object.keys(getProgressSnapshot()).length : 0;
  const accountEmail = user?.email || "Fortschritt lokal gespeichert";

  async function refreshUser() {
    setProfileChecked(false);
    try {
      const currentUser = await getCurrentUser();
      setUser(currentUser);
      if (!currentUser) {
        setProfile(null);
        setProfileChecked(true);
        return;
      }
      const currentProfile = await getCurrentProfile(currentUser);
      setProfile(currentProfile);
      const storedName = currentProfile?.display_name?.trim();
      if (storedName) {
        setName(storedName);
        if (window.localStorage.getItem(NAME_KEY) !== storedName) {
          window.localStorage.setItem(NAME_KEY, storedName);
          window.dispatchEvent(new CustomEvent(PROFILE_NAME_CHANGED_EVENT, { detail: storedName }));
        }
      }
      setProfileChecked(true);
    } catch {
      // A temporary profile/network failure must not force the name dialog open.
      setProfileChecked(false);
    }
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

  function openAuth(mode: AuthMode, detail: number) {
    authOpeningInput.current = detail > 0 ? "pointer" : "keyboard";
    setStatus("");
    setAuthMode(mode);
    setAuthOpen(true);
    setOpen(false);
    if (mode === "name") setAuthName(displayName);
  }

  async function login() {
    await run(async () => {
      await signInWithPassword(email.trim(), password, rememberMe);
      await refreshUser();
      const merged = await syncAllProgress();
      setStatus(`${Object.keys(merged).length} Fortschritte synchronisiert.`);
      setAuthOpen(false);
    });
  }

  async function createAccount() {
    await run(async () => {
      const cleanName = authName.trim();
      if (!cleanName) throw new Error("Bitte gib deinen Namen ein.");
      if (!email.trim() || !password) throw new Error("Bitte gib E-Mail und Passwort ein.");

      const cleanEmail = email.trim();
      const result = await signUpWithPassword(cleanEmail, password, cleanName, rememberMe);
      setName(cleanName);
      window.localStorage.setItem(NAME_KEY, cleanName);

      if (result.requiresEmailConfirmation) {
        setPendingEmail(cleanEmail);
        setAuthMode("check-email");
        setStatus("");
        return;
      }

      await updateCurrentProfileName(cleanName);
      await refreshUser();
      const merged = await syncAllProgress();
      setStatus(`Account erstellt · ${Object.keys(merged).length} Fortschritte synchronisiert.`);
      setAuthOpen(false);
    });
  }

  async function resendConfirmation() {
    await run(async () => {
      const targetEmail = (pendingEmail || email).trim();
      if (!targetEmail) throw new Error("Bitte gib zuerst deine E-Mail-Adresse ein.");
      await resendSignupConfirmation(targetEmail);
      setPendingEmail(targetEmail);
      setStatus("Falls diese Adresse noch bestätigt werden muss, erhältst du einen neuen Link.");
    });
  }

  async function syncNow() {
    await run(async () => {
      const merged = await syncAllProgress();
      setStatus(`${Object.keys(merged).length} Fortschritte synchronisiert.`);
    });
  }

  async function logout() {
    await run(async () => {
      await signOut();
      await clearOAuthClientSession();
      setUser(null);
      setProfile(null);
      setProfileChecked(true);
      setAuthOpen(false);
      setStatus("Abgemeldet. Lokaler Fortschritt bleibt erhalten.");
    });
  }

  async function startOAuth(provider: AtlasOAuthProvider) {
    await run(async () => {
      await signInWithOAuthProvider(provider, rememberMe);
    });
  }

  async function saveName() {
    await run(async () => {
      const nextName = authName.trim();
      if (!nextName) throw new Error("Bitte gib deinen Namen ein.");
      setName(nextName);
      window.localStorage.setItem(NAME_KEY, nextName);
      if (user && cloudSyncAvailable()) {
        const updated = await updateCurrentProfileName(nextName);
        setProfile(updated);
      }
      window.dispatchEvent(new CustomEvent(PROFILE_NAME_CHANGED_EVENT, { detail: nextName }));
      closeAuth();
    });
  }

  function closeMenu() {
    setOpen(false);
    if (!compact) triggerRef.current?.focus({ preventScroll: true });
  }

  function closeAuth() {
    restoreAuthFocus.current = true;
    setAuthOpen(false);
  }

  const menuContent = (dismiss: MouseEventHandler<HTMLButtonElement>) => (
    <>
      <div className="account-popover-head">
        <div className="account-popover-mark">{initials}</div>
        <div className="account-popover-identity">
          <strong className="account-name">{displayName || "Gastprofil"}</strong>
          <p className="account-email">{accountEmail}</p>
        </div>
        <button className="account-popover-close" onClick={dismiss} type="button" aria-label="Account-Menü schliessen">
          <AtlasIcon name="x" size={18} />
        </button>
      </div>

      <div className="account-popover-list">
        <AccountMenuItem
          detail="Name, Studium und Konto"
          icon="settings"
          label="Mein Profil"
          onClick={() => {
            setOpen(false);
            router.push("/settings");
          }}
        />
        <AccountInfoRow detail="Deutsch" icon="globe" label="Sprache" />
        <AccountInfoRow detail="System" icon="palette" label="Erscheinungsbild" />
        <AccountMenuItem
          detail="E-Mail öffnen"
          icon="mail"
          label="Kontaktiere uns"
          onClick={() => {
            window.location.href = `mailto:${CONTACT_EMAIL}?subject=ATLAS%20Feedback`;
          }}
        />
        <AccountMenuItem
          detail="Wie ATLAS Daten verarbeitet"
          icon="shield"
          label="Datenschutz"
          onClick={() => {
            setOpen(false);
            router.push("/datenschutz");
          }}
        />
        <AccountMenuItem
          detail="Regeln für die Nutzung"
          icon="clipboard"
          label="Nutzungsbedingungen"
          onClick={() => {
            setOpen(false);
            router.push("/nutzungsbedingungen");
          }}
        />
      </div>

      {!cloudSyncAvailable() && (
        <p className="account-note">Account-Sync ist noch nicht konfiguriert. Dein Fortschritt bleibt lokal.</p>
      )}

      {cloudSyncAvailable() && user && (
        <div className="account-popover-list account-popover-list--sync">
          <p className="account-note">
            {localProgressCount} lokale Übungen · Rolle: {profile?.role === "admin" ? "Administrator:in" : "Teilnehmer:in"}
          </p>
          <AccountMenuItem
            detail={busy ? "Abgleich läuft" : "Automatisch jede Minute"}
            disabled={busy}
            icon="sync"
            label="Jetzt synchronisieren"
            onClick={() => void syncNow()}
          />
          <AccountMenuItem
            danger
            detail="Lokal bleibt alles erhalten"
            disabled={busy}
            icon="logout"
            label="Abmelden"
            onClick={() => void logout()}
          />
        </div>
      )}

      {cloudSyncAvailable() && !user && (
        <div className="account-popover-list account-popover-list--sync">
          <AccountMenuItem
            detail="Fortschritt zwischen Geräten sichern"
            icon="sync"
            label="Anmelden"
            onClick={(event) => openAuth("signin", event.detail)}
          />
          <AccountMenuItem
            detail="Neuen ATLAS Account erstellen"
            icon="user"
            label="Registrieren"
            onClick={(event) => openAuth("signup", event.detail)}
          />
        </div>
      )}

      {status && <p className="account-status" role="status">{status}</p>}
    </>
  );

  return (
    <>
      <div className="account-menu" ref={menuRef}>
        <button
          type="button"
          className="account-avatar"
          aria-label={supporter ? "Account-Menü, ATLAS Supporter*in" : "Account-Menü"}
          aria-controls={open && !compact ? popoverId : undefined}
          aria-expanded={open}
          aria-haspopup="dialog"
          ref={triggerRef}
          onClick={(event) => {
            pointerEntry.current = event.detail > 0;
            setOpen((value) => !value);
          }}
        >
          <span className="account-avatar-mark">
            {initials}
            {supporter && <SupporterBadge compact />}
          </span>
          <span className="account-avatar-copy">
            <strong>{displayName || "Gastprofil"}</strong>
            <small title={isAdmin ? "Alle Studienjahre" : semesterHeading(studySettings)}>
              {isAdmin ? "Alle Studienjahre" : semesterHeading(studySettings)
                .replace("Studienjahr", "Jahr").replace("Fachsemester", "Sem.").replace("Semester", "Sem.")}
            </small>
          </span>
          <AtlasIcon className="account-avatar-chevron" name="chevronRight" />
        </button>

        {open && (compact ? (
          <AtlasDialog
            className="account-popover"
            label="Account-Menü"
            onDismiss={closeMenu}
            openingInput={pointerEntry.current ? "pointer" : "keyboard"}
          >
            {menuContent}
          </AtlasDialog>
        ) : (
          <div
            aria-label="Account-Menü"
            className="account-popover"
            data-pointer-entry={pointerEntry.current || undefined}
            id={popoverId}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (next && !menuRef.current?.contains(next)) setOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                closeMenu();
              }
            }}
            ref={popoverRef}
            role="dialog"
          >
            {menuContent(closeMenu)}
          </div>
        ))}
      </div>

      {authOpen && (
        <AtlasDialog
          className="auth-modal"
          label={authMode === "signup"
            ? "Registrieren"
            : authMode === "name"
              ? "Profilname"
              : authMode === "check-email"
                ? "E-Mail bestätigen"
                : "Anmelden"}
          onDismiss={requiresName ? undefined : closeAuth}
          openingInput={authOpeningInput.current}
        >
          {(dismiss) => (
            <>
              {!requiresName && (
                <button className="auth-modal-close" type="button" aria-label="Schliessen" onClick={dismiss}>
                  <AtlasIcon name="x" size={18} />
                </button>
              )}

              <div className="auth-modal-mark">
                <AtlasLogo size={38} />
              </div>

              <div className="auth-modal-copy">
                <div className="eyebrow">ATLAS Account</div>
                <h2>
                  {authMode === "signup"
                    ? "Account erstellen"
                    : authMode === "name"
                      ? "Wie dürfen wir dich nennen?"
                      : authMode === "check-email"
                        ? "Prüfe dein Postfach"
                        : "Willkommen zurück"}
                </h2>
                <p>
                  {authMode === "signup"
                    ? "Erstelle deinen Account und synchronisiere deinen Lernfortschritt."
                    : authMode === "name"
                      ? "Bitte ergänze deinen Namen, damit Freigaben und Feedback sauber zugeordnet werden können."
                      : authMode === "check-email"
                        ? `Wir haben eine Bestätigungsmail an ${pendingEmail || email} gesendet. Öffne den Link, um deinen ATLAS Account freizuschalten.`
                        : "Melde dich an, um deinen Fortschritt und Freigaben zu synchronisieren."}
                </p>
              </div>

              {authMode !== "name" && authMode !== "check-email" && (
                <div className="auth-tabs" role="group" aria-label="Account-Aktion">
                  <button aria-pressed={authMode === "signin"} className={authMode === "signin" ? "is-active" : ""} type="button" onClick={() => setAuthMode("signin")}>
                    Anmelden
                  </button>
                  <button aria-pressed={authMode === "signup"} className={authMode === "signup" ? "is-active" : ""} type="button" onClick={() => setAuthMode("signup")}>
                    Registrieren
                  </button>
                </div>
              )}

              {authMode === "check-email" ? (
                <div className="auth-confirmation-pending">
                  <div className="auth-confirmation-icon">
                    <AtlasIcon name="check" size={24} />
                  </div>
                  <p>
                    Nach der Bestätigung wirst du auf eine sichere ATLAS-Seite weitergeleitet und automatisch angemeldet.
                  </p>
                  <button aria-busy={busy} className="btn-primary auth-submit" disabled={busy} type="button" onClick={() => void resendConfirmation()}>
                    <ActionLabel busy={busy}>Bestätigungsmail erneut senden</ActionLabel>
                  </button>
                  <button className="btn-secondary auth-submit" type="button" onClick={() => {
                    setAuthMode("signin");
                    setStatus("");
                  }}>
                    Zur Anmeldung
                  </button>
                  {status && <p className="account-status" role="status">{status}</p>}
                </div>
              ) : (
              <div className="auth-form">
                {authMode !== "name" && (
                  <>
                    <div className="auth-provider-grid" aria-label="Mit externem Anbieter fortfahren">
                      {OAUTH_PROVIDERS.map((item) => (
                        <button
                          className="auth-provider-button"
                          disabled={busy}
                          key={item.provider}
                          onClick={() => void startOAuth(item.provider)}
                          type="button"
                        >
                          <span><GoogleMark alt="" src="/google-sign-in-mark.png" width={20} height={20} /></span>
                          <strong>Mit {item.label} fortfahren</strong>
                        </button>
                      ))}
                    </div>
                    <div className="auth-divider" role="presentation">
                      <span>oder mit E-Mail</span>
                    </div>
                  </>
                )}

                {(authMode === "signup" || authMode === "name") && (
                  <label>
                    <span>Name</span>
                    <input
                      ref={nameInputRef}
                      className="input"
                      name="atlas-auth-name"
                      autoComplete="name"
                      value={authName}
                      onChange={(event) => setAuthName(event.target.value)}
                      placeholder="Vorname Nachname"
                    />
                  </label>
                )}

                {authMode !== "name" && (
                  <>
                    <label>
                      <span>E-Mail</span>
                      <input
                        className="input"
                        type="email"
                        name="atlas-account-email"
                        autoComplete="username"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="name@example.com"
                      />
                    </label>
                    <label>
                      <span>Passwort</span>
                      <input
                        className="input"
                        type="password"
                        name="atlas-account-password"
                        autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") void (authMode === "signup" ? createAccount() : login());
                        }}
                        placeholder="Passwort"
                      />
                    </label>
                    <label className="auth-remember-row">
                      <input
                        checked={rememberMe}
                        onChange={(event) => setRememberMe(event.target.checked)}
                        type="checkbox"
                      />
                      <span aria-hidden="true" className="auth-checkbox">
                        {rememberMe && <AtlasIcon name="check" size={14} />}
                      </span>
                      <span className="auth-remember-copy">
                        <strong>Eingeloggt bleiben</strong>
                        <small>Auf diesem Gerät angemeldet bleiben.</small>
                      </span>
                    </label>
                  </>
                )}

                {authMode === "name" ? (
                  <button aria-busy={busy} className="btn-primary auth-submit" disabled={busy || !authName.trim()} type="button" onClick={() => void saveName()}>
                    <ActionLabel busy={busy}>Name speichern</ActionLabel>
                  </button>
                ) : authMode === "signup" ? (
                  <button aria-busy={busy} className="btn-primary auth-submit" disabled={busy || !authName.trim() || !email || !password} type="button" onClick={() => void createAccount()}>
                    <ActionLabel busy={busy}>Registrieren</ActionLabel>
                  </button>
                ) : (
                  <>
                    <button aria-busy={busy} className="btn-primary auth-submit" disabled={busy || !email || !password} type="button" onClick={() => void login()}>
                      <ActionLabel busy={busy}>Anmelden</ActionLabel>
                    </button>
                    <Link prefetch={false} className="auth-text-button" href="/auth/reset-password" onClick={closeAuth}>Passwort vergessen?</Link>
                    <button className="auth-text-button" disabled={busy || !email.trim()} type="button" onClick={() => void resendConfirmation()}>
                      Bestätigungsmail erneut senden
                    </button>
                  </>
                )}

                {status && <p className="account-status" role="status">{status}</p>}
              </div>
              )}
            </>
          )}
        </AtlasDialog>
      )}
    </>
  );
}

function AccountMenuItem({
  danger = false,
  detail,
  disabled = false,
  icon,
  label,
  onClick
}: {
  danger?: boolean;
  detail?: string;
  disabled?: boolean;
  icon: AtlasIconName;
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <button
      className={danger ? "account-popover-row is-danger" : "account-popover-row"}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="account-popover-row-icon">
        <AtlasIcon name={icon} />
      </span>
      <span className="account-popover-row-copy">
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <AtlasIcon className="account-popover-row-chevron" name="chevronRight" />
    </button>
  );
}

function AccountInfoRow({
  detail,
  icon,
  label
}: {
  detail: string;
  icon: AtlasIconName;
  label: string;
}) {
  return (
    <div className="account-popover-row account-popover-row--static">
      <span className="account-popover-row-icon">
        <AtlasIcon name={icon} />
      </span>
      <span className="account-popover-row-copy">
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
    </div>
  );
}

function friendlyAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Aktion fehlgeschlagen.";
  const normalized = message.toLowerCase();

  if (normalized.includes("invalid login credentials")) return "Prüfe die beim Registrieren verwendete E-Mail-Adresse. Wenn du dich mit Google registriert hast, wähle «Mit Google fortfahren». Über «Passwort vergessen?» kannst du ein Passwort setzen.";
  if (normalized.includes("user already registered") || normalized.includes("already registered")) return "Für diese E-Mail existiert bereits ein Account. Bitte melde dich an.";
  if (normalized.includes("password") && normalized.includes("weak")) return "Das Passwort ist zu schwach. Bitte wähle ein längeres Passwort.";
  if (normalized.includes("email not confirmed")) return "Bitte bestätige zuerst deine E-Mail-Adresse. Du kannst die Bestätigungsmail unten erneut senden.";
  if (normalized.includes("e-mail") && normalized.includes("bestätigung")) return message;
  if (normalized.includes("http 400")) return "Supabase hat die Anfrage abgelehnt. Prüfe die E-Mail-Adresse, das Passwort und ob der Bestätigungslink noch gültig ist.";

  return message;
}
