"use client";
import { Pending } from "@/components/ui/Pending";
import { useEffect, useState, useRef } from "react";
import { ensureSession, getStoredSession } from "@/lib/supabaseClient";
import type { Filters } from "@/lib/editorial/model";
import s from "./Desk.module.css";
export const number = (x?: number | null) => (x == null ? "–" : new Intl.NumberFormat("de-CH").format(x));
export const stamp = (x?: string) =>
  x
    ? new Date(x).toLocaleString("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" })
    : "–";
export function age(x: string) {
  if (!x) return "Alter unbekannt";
  const n = Math.max(0, Math.floor((Date.now() - Date.parse(x)) / 60000));
  return n < 60 ? n + " Min." : n < 1440 ? Math.floor(n / 60) + " Std." : Math.floor(n / 1440) + " T.";
}
export function saveFile(text: string, name: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function api<T>(cmd: object, signal?: AbortSignal): Promise<T> {
  const session = await ensureSession();
  if (!session) throw new Error("Admin-Konto erforderlich. Bitte erneut anmelden.");
  const res = await fetch("/api/admin/editorial", {
    method: "POST",
    cache: "no-store",
    headers: { "content-type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify(cmd),
    signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(30_000)]) : undefined,
  });
  const result = await res.json().catch(() => null);
  if (
    !res.ok ||
    !result ||
    ((cmd as { op?: string }).op === "overview" && (!Array.isArray(result.tasks) || !result.data))
  )
    throw new Error(result?.error || "Server nicht erreichbar. Bitte erneut versuchen.");
  return result;
}
export function useRead<T>(cmd: object | null) {
  const key = JSON.stringify(cmd);
  const fresh = useRef(false);
  const [revision, set] = useState(0),
    [state, update] = useState<{ data?: T; error?: string; pending: boolean; key?: string }>({ pending: true });
  useEffect(() => {
    const payload = JSON.parse(key);
    if (!payload) return;
    const control = new AbortController();
    update((v) => ({ data: v.key === key ? v.data : undefined, pending: true, key }));
    void api<T>({ ...payload, refresh: payload.refresh || fresh.current }, control.signal)
      .then((data) => {
        if (!control.signal.aborted) {
          fresh.current = false;
          update({ data, pending: false, key });
        }
      })
      .catch((e) => {
        if (!control.signal.aborted) update({ error: e.message, pending: false, key });
      });
    return () => control.abort();
  }, [key, revision]);
  return {
    ...state,
    refresh: () => {
      fresh.current = true;
      set((n) => n + 1);
    },
  };
}
export function Status({ value }: { value: { pending: boolean; error?: string; refresh: () => void; data?:unknown } }) {
  return value.error ? (
    <div role="alert" className={s.warning}>
      {value.error} <button onClick={value.refresh}>Erneut versuchen</button>
    </div>
  ) : value.pending && !value.data ? (
    <Pending shape="list" label="Redaktionsdaten laden"/>
  ) : null;
}
export function memory<T>(key: string, initial: T, local = false): T {
  try {
    return (
      JSON.parse(
        (local ? localStorage : sessionStorage).getItem(
          "atlas:desk:" + getStoredSession()?.user.id + ":" + key,
        ) || "null",
      ) ?? initial
    );
  } catch {
    return initial;
  }
}
export function remember(key: string, value: unknown, local = false) {
  try {
    (local ? localStorage : sessionStorage).setItem(
      "atlas:desk:" + getStoredSession()?.user.id + ":" + key,
      JSON.stringify(value),
    );
  } catch {}
}
export function clearSession() {
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("atlas:desk:"))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {}
}
export function go(view: string, filters?: Filters, target = "", tab = "Liste") {
  if (!canLeave()) return;
  if (filters)
    remember("state:" + view, { filters, page: 0, target, tab: target && tab === "Liste" ? "Prüfen" : tab });
  if (window.location.hash === "#" + view) window.dispatchEvent(new Event("atlas:desk-open"));
  else window.location.hash = view;
}
export function canLeave() {
  if (!document.querySelector("[data-dirty=true]")) return true;
  if (!confirm("Ungesicherte Änderungen verwerfen und Ansicht wechseln?")) return false;
  document.querySelectorAll("[data-dirty=true]").forEach((el) => el.removeAttribute("data-dirty"));
  return true;
}
export function Warnings({ items }: { items?: string[] }) {
  return items?.length ? (
    <details className={s.warning}>
      <summary>
        Unvollständige Daten · {items[0]} {items.length > 1 ? "(+" + (items.length - 1) + ")" : ""}
      </summary>
      {items.map((x, i) => (
        <p key={i}>{x}</p>
      ))}
      <p>Zahlen gelten für die geladenen Quellen.</p>
    </details>
  ) : null;
}
