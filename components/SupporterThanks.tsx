"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { ensureSession, getStoredSession, restRequest } from "@/lib/supabaseClient";
import { AtlasDialog } from "./ui/AtlasDialog";
import styles from "./SupporterThanks.module.css";

type Note = { id: string; title: string; body: string };
const pendingKey = (account: string) => `atlas:thanks-dismissed:${account}`;

async function acknowledge(account: string, id: string) {
  const session = await ensureSession();
  if (session?.user.id !== account) return;
  await restRequest(`atlas_profile_thanks?recipient_id=eq.${encodeURIComponent(account)}&id=eq.${encodeURIComponent(id)}`,
    { method: "DELETE", keepalive: true, cache: "no-store" }, session.access_token);
  try {
    if (localStorage.getItem(pendingKey(account)) === id) localStorage.removeItem(pendingKey(account));
  } catch { /* Storage is optional. */ }
}

export function SupporterThanks({ account }: { account: string }) {
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const session = await ensureSession();
      if (signal.aborted || session?.user.id !== account) return;
      const [row] = await restRequest<Note[]>(
        `atlas_profile_thanks?select=id,title,body&recipient_id=eq.${encodeURIComponent(account)}&limit=1`,
        { signal, cache: "no-store" }, session.access_token);
      if (!row || signal.aborted || getStoredSession()?.user.id !== account) return;
      try {
        if (localStorage.getItem(pendingKey(account)) === row.id) return acknowledge(account, row.id);
      } catch { /* Private browsing. */ }
      setNote(row);
    }
    function dismissedElsewhere(event: StorageEvent) {
      if (event.key === pendingKey(account) && event.newValue) {
        setNote(value => value?.id === event.newValue ? null : value);
      }
    }
    void load().catch(() => undefined);
    window.addEventListener("storage", dismissedElsewhere);
    return () => {
      controller.abort();
      window.removeEventListener("storage", dismissedElsewhere);
    };
  }, [account]);
  if (!note || getStoredSession()?.user.id !== account) return null;
  function close() {
    if (!note) return;
    setNote(null);
    try { localStorage.setItem(pendingKey(account), note.id); } catch { /* Server is authoritative. */ }
    void acknowledge(account, note.id).catch(() => undefined);
  }
  return <AtlasDialog className={styles.panel} label={note.title} onDismiss={close}>
    {dismiss => <div className={styles.letter}>
      <span className={styles.stamp}><Heart fill="currentColor" aria-hidden /> ATLAS</span>
      <h2>{note.title}</h2>
      <p>{note.body}</p>
      <div>Herzliche Grüsse<br /><strong>Tim Weibel</strong></div>
      <button type="button" className="btn-primary" onClick={event => dismiss(event)}>Schliessen</button>
    </div>}
  </AtlasDialog>;
}
