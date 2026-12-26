"use client";

import { ActionLabel, Pending } from "@/components/ui/Pending";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminWorkspace } from "./admin/AdminWorkspace";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession, ensureSession } from "@/lib/supabaseClient";

export function AdminGate() {
  const [editorial, setEditorial] = useState<boolean>();
  const [retry, setRetry] = useState(0);
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState("");
  const [checkingAccount, setCheckingAccount] = useState(true);

  useEffect(() => {
    let generation = 0;
    let owner = getStoredSession()?.user.id;
    const changed = () => {
      const next = getStoredSession()?.user.id;
      if (next !== owner) {
        owner = next;
        setUnlocked(false);
        setAccount(next || "");
        void checkAdminAccount();
      }
    };
    async function checkAdminAccount() {
      const current = ++generation;
      setEditorial(undefined);
      setError("");
      setCheckingAccount(true);
      try {
        const session = await ensureSession().catch(() => null);
        const existing = await fetch("/api/admin/access", {
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
          headers: session ? { Authorization: "Bearer " + session.access_token } : {},
        });
        const state = await existing.json();
        if (current !== generation) return;
        if ((!existing.ok && existing.status !== 401) || typeof state.authenticated !== "boolean")
          throw new Error("Adminstatus fehlt");
        setAccount(session?.user.id || "");
        if (existing.ok && state.authenticated) {
          setUnlocked(true);
          setError("");
          return;
        }

        if (session) {
          const response = await fetch("/api/admin/access", {
            method: "POST",
            signal: AbortSignal.timeout(20_000),
            headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
            body: "{}",
          });
          if (response.ok && current === generation) {
            setUnlocked(true);
            setError("");
            return;
          }
        }
        if (current === generation) setEditorial(state.editorial === true);
      } catch {
        if (current === generation) setError("Der Adminstatus konnte gerade nicht geprüft werden.");
      } finally {
        if (current === generation) setCheckingAccount(false);
      }
    }

    void checkAdminAccount();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, changed);
    window.addEventListener("storage", changed);
    return () => {
      generation += 1;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, changed);
      window.removeEventListener("storage", changed);
    };
  }, [retry]);

  async function login() {
    setCheckingAccount(true);
    setError("");
    try {
      const response = await fetch("/api/admin/access", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || "Admin-Zugang abgelehnt.");
      setUnlocked(true);
      setPassword("");
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Admin-Zugang abgelehnt.");
    } finally {
      setCheckingAccount(false);
    }
  }

  if (unlocked) return <AdminWorkspace key={account} />;

  return (
    <main className="shell admin-login-page">
      <Link className="btn-secondary inline-flex items-center" href="/">
        Zur App
      </Link>
      <section className="glass admin-login-card mx-auto mt-8 max-w-xl">
        <h1>ATLAS Admin</h1>
        {editorial === undefined ? (
          error ? (
            <div role="alert">
              <p>{error}</p>
              <button type="button" className="learn-link" onClick={() => setRetry((n) => n + 1)}>
                Erneut versuchen
              </button>
            </div>
          ) : (
            <Pending shape="list" layout="compact" label="Adminzugang prüfen" />
          )
        ) : (
          <>
            <p className="mt-3 text-[var(--muted)]">
              {editorial
                ? "Melde dich in ATLAS mit einem Admin-Konto an, um die Redaktion zu öffnen."
                : "Mit einem Admin-Konto öffnet sich die Verwaltung automatisch. Alternativ kannst du das Admin-Passwort eingeben."}
            </p>
            {editorial ? (
              <Link className="btn-primary inline-flex mt-5" href="/">
                Zur Anmeldung
              </Link>
            ) : (
              <form
                className="mt-5 grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void login();
                }}
              >
                <label className="grid gap-1">
                  Admin-Passwort
                  <input
                    autoComplete="current-password"
                    className="input"
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type="password"
                    value={password}
                  />
                </label>
                {error && (
                  <p className="text-sm text-red-600" role="alert">
                    {error}
                  </p>
                )}
                <button
                  aria-busy={checkingAccount}
                  className="btn-primary"
                  disabled={checkingAccount || !password}
                  type="submit"
                >
                  <ActionLabel busy={checkingAccount}>Verwaltung öffnen</ActionLabel>
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
