"use client";

import { useEffect, useState } from "react";
import { acknowledgeFirstYearRevision, firstYearRevisionSeen } from "@/lib/firstYearRevision";
import { getStoredSession } from "@/lib/supabaseClient";
import { AtlasDialog } from "../ui/AtlasDialog";
import { AtlasIcon } from "../AtlasIcon";
import styles from "./FirstYearRevision.module.css";

const title = "Bessere Übungsfragen";

export function FirstYearRevision({ account, onDismiss }: { account: string; onDismiss: () => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Wait for the foreground and the first paint. Do not queue a second
    // interruption behind a payment, support or account dialog.
    let frame = 0;
    function check() {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      frame = requestAnimationFrame(() => {
        if (document.hidden || getStoredSession()?.user.id !== account) return;
        document.removeEventListener("visibilitychange", check);
        if (firstYearRevisionSeen(account) || location.hash.startsWith("#atlas-") ||
            document.querySelector('dialog[open], [aria-modal="true"], [role="dialog"]:not(dialog)')) return;
        setOpen(true);
      });
    }
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", check);
    };
  }, [account]);

  if (!open) return null;
  return (
    <AtlasDialog className={styles.panel} label={title}
      onDismissStart={() => acknowledgeFirstYearRevision(account)} onDismiss={onDismiss}>
      {dismiss => (
        <div className={styles.content}>
          <header className={styles.head}>
            <h2 tabIndex={-1}>{title}</h2>
            <button type="button" className={styles.close} aria-label="Schliessen" onClick={dismiss}>
              <AtlasIcon name="x" size={19} />
            </button>
          </header>
          <p>Wir haben 1’200 Fragen aus dem Herbstsemester des 1. Studienjahrs überarbeitet.</p>
          <ul className={styles.list}>
            <li><AtlasIcon name="neuro" size={24} /><span>Mehr Fragen zu Ursache und Wirkung</span></li>
            <li><AtlasIcon name="chart" size={24} /><span>115 Fragen mit Abbildungen</span></li>
            <li><AtlasIcon name="checklist" size={24} /><span>Erklärungen zu jeder Antwortoption</span></li>
          </ul>
          <button type="button" className={`btn-primary ${styles.confirm}`} onClick={dismiss}>Alles klar</button>
        </div>
      )}
    </AtlasDialog>
  );
}
