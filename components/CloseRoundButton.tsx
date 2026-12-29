"use client";

import { useRef, useState } from "react";
import { clearActiveQuizSession } from "@/lib/progressStore";
import { getStoredSession } from "@/lib/supabaseClient";
import type { ActiveQuizSession } from "@/lib/types";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDialog } from "./ui/AtlasDialog";
import styles from "./CloseRoundButton.module.css";

type Round = { id: string; title: string; session?: ActiveQuizSession };
type Selection = Round & { owner?: string; input: "keyboard" | "pointer" };

export function CloseRoundButton({ id, title, session }: Round) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<Selection>();
  const [error, setError] = useState("");
  const daily = id.startsWith("atlas_day_");
  if (!session && !daily) return null;

  function confirm(round: Selection) {
    const row = trigger.current?.closest("li");
    const section = trigger.current?.closest("section");
    const main = trigger.current?.closest("main");
    try {
      if (round.owner !== getStoredSession()?.user.id || !clearActiveQuizSession(round.id, round.session)) {
        setError("Die Runde hat sich inzwischen geändert. Prüfe den aktuellen Stand und versuche es erneut.");
        return;
      }
    } catch {
      setError("Die Runde bleibt offen. Prüfe den freien Speicherplatz auf deinem Gerät.");
      return;
    }
    setSelected(undefined);
    // The trigger disappears together with its row. Keep keyboard navigation
    // near the next available action, including after the last training round.
    if (round.input === "keyboard") requestAnimationFrame(() => {
      const scope = section?.isConnected ? section : main;
      const links = "a[href], button:not(:disabled), summary";
      const next = (row?.isConnected && row.querySelector<HTMLElement>("a[href]")) ||
        scope?.querySelector<HTMLElement>("[data-next]") || scope?.querySelector<HTMLElement>(links) ||
        main?.querySelector<HTMLElement>(links);
      next?.focus({ preventScroll: true });
    });
  }

  return <>
    <button type="button" ref={trigger} className={styles.close} aria-haspopup="dialog"
      title="Ohne Wertung schliessen" aria-label={`Runde ohne Wertung schliessen · ${title}`}
      onClick={event => {
        setError("");
        setSelected({ id, title, session, owner: getStoredSession()?.user.id,
          input: event.detail === 0 ? "keyboard" : "pointer" });
      }}>
      <span><AtlasIcon name="x" size={16}/></span>
    </button>
    {selected && selected.id === id && <AtlasDialog
      label={`Runde ohne Wertung schliessen? ${selected.title}`}
      className={styles.dialog}
      openingInput={selected.input}
      onDismiss={() => setSelected(undefined)}
    >
      {dismiss => <>
        <h2>Runde ohne Wertung schliessen?</h2>
        <p className={styles.title}>{selected.title}</p>
        <p>Der Zwischenstand geht verloren. Deine bisherigen Ergebnisse und deine Readiness bleiben gleich.</p>
        {daily && <p>Der Start zählt weiterhin zum Tageslimit.</p>}
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
          <button type="button" className="btn-secondary" onClick={dismiss}>Abbrechen</button>
          <button type="button" className="btn-danger" onClick={() => confirm(selected)}>Ohne Wertung schliessen</button>
        </div>
      </>}
    </AtlasDialog>}
  </>;
}
