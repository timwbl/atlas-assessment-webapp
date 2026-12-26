"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ensureSession } from "@/lib/supabaseClient";
import { parseSupportAmount, supportAmountLabel } from "@/lib/supportAmount";
import { CONTACT_EMAIL } from "@/lib/legal";
import { AtlasIcon } from "./AtlasIcon";
import { AtlasDialog } from "./ui/AtlasDialog";
import { ActionLabel } from "./ui/Pending";
import styles from "./SupportAtlas.module.css";

type View = "input" | "checking" | "pending" | "paid" | "cancelled";

async function requestStripe(data: object, signal?: AbortSignal) {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte melde dich erneut an.");
  const response = await fetch("/api/support/checkout", {
    method:"POST", cache:"no-store", signal,
    headers:{ Authorization:`Bearer ${session.access_token}`, "Content-Type":"application/json" },
    body:JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Stripe ist gerade nicht verfügbar.");
  return result;
}

export function SupportAtlas({ showTrigger }: { showTrigger: boolean }) {
  const [open,setOpen] = useState(false);
  const [view,setView] = useState<View>("input");
  const [value,setValue] = useState("");
  const [paid,setPaid] = useState(0);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [reference,setReference] = useState("");
  const attempt = useRef("");
  const sending = useRef<AbortController | null>(null);
  const amount = parseSupportAmount(value);

  useEffect(()=>{
    const result = /^#atlas-support=(cancelled|cs_(?:test|live)_[a-zA-Z0-9]{10,180})$/.exec(location.hash)?.[1];
    if (result) {
      history.replaceState(history.state,"",location.pathname+location.search);
      setOpen(true);
      if (result === "cancelled") setView("cancelled");
      else { setReference(result); setView("checking"); }
    }
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) { setBusy(false); sending.current = null; }
    };
    window.addEventListener("pageshow",reset);
    return ()=>{ sending.current?.abort(); window.removeEventListener("pageshow",reset); };
  },[]);

  useEffect(()=>{
    if (!open || !reference || view !== "checking") return;
    const controller = new AbortController();
    void requestStripe({sessionId:reference},controller.signal).then(result=>{
      if (controller.signal.aborted) return;
      if (result.paid) { setPaid(result.amount); setView("paid"); }
      else setView("pending");
    }).catch(()=>{ if (!controller.signal.aborted) setView("pending"); });
    return ()=>controller.abort();
  },[open,reference,view]);

  function change(input: string) {
    setValue(input);
    setMessage("");
    attempt.current = "";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!amount || busy || sending.current) return;
    const controller = new AbortController();
    sending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      attempt.current ||= crypto.randomUUID();
      const {url} = await requestStripe({amount,attempt:attempt.current},controller.signal);
      if (controller.signal.aborted) return;
      if (!url || new URL(url).origin !== "https://checkout.stripe.com") throw new Error();
      window.location.assign(url);
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessage(error instanceof Error && error.message && !(error instanceof TypeError)
        ? error.message : "Der Checkout konnte nicht geladen werden. Prüfe deine Verbindung.");
      sending.current = null;
      setBusy(false);
    }
  }

  function close() {
    sending.current?.abort();
    sending.current = null;
    setBusy(false);
    setOpen(false);
    setView("input");
    setReference("");
    change("");
  }

  return <>
    {/* Keep checkout return handling mounted even if the role changes. */}
    {showTrigger && <button type="button" className={styles.trigger} aria-haspopup="dialog" aria-label="Unterstütze ATLAS"
      onClick={()=>setOpen(true)}>
      <AtlasIcon name="heart" size={17} aria-hidden/>
      <span>Unterstütze <span>ATLAS</span></span>
    </button>}
    {open && <AtlasDialog className={styles.modal} label="Unterstütze ATLAS" onDismiss={close}>
      {dismiss=><div className={styles.content}>
        <div className={styles.top}>
          <span className={styles.heart}><AtlasIcon name={view === "paid" ? "check" : "heart"} size={27} aria-hidden/></span>
          <button type="button" onClick={()=>dismiss()} aria-label="Schliessen"><AtlasIcon name="x" size={19}/></button>
        </div>
        {view === "input" ? <>
          <h2>Unterstütze ATLAS</h2>
          <p>Mit einem freiwilligen Beitrag hilfst du, die Lernplattform zu betreiben und weiterzuentwickeln.</p>
          <ul>
            <li><AtlasIcon name="globe" size={18}/>Hosting und Datenspeicher</li>
            <li><AtlasIcon name="book" size={18}/>Neue Fragen und bessere Erklärungen</li>
            <li><AtlasIcon name="spark" size={18}/>Neue Lernfunktionen</li>
          </ul>
          <form onSubmit={submit} aria-busy={busy}>
            <label htmlFor="support-amount">Dein einmaliger Beitrag</label>
            <div className={styles.presets}>
              {[2,5,10,20].map(n=><button type="button" key={n} disabled={busy}
                aria-pressed={amount===n*100} onClick={()=>change(String(n))}>CHF {n}</button>)}
            </div>
            <div className={styles.amount}>
              <span>CHF</span>
              <input id="support-amount" inputMode="decimal" type="text" placeholder="Freier Betrag"
                value={value} onChange={e=>change(e.target.value)} disabled={busy} autoComplete="off"
                aria-describedby="support-hint" aria-invalid={!!value && !amount}/>
            </div>
            <small id="support-hint" className={value && !amount ? styles.error : ""}>
              {value && !amount ? "Bitte gib mindestens CHF 0.50 mit höchstens zwei Nachkommastellen ein." :
                "Ab CHF 0.50 · Kein Abo · Keine zusätzlichen Zugangsrechte"}
            </small>
            {message && <p role="alert" className={styles.error}>{message}</p>}
            <button type="submit" className={`btn-primary ${styles.cta}`} aria-busy={busy} disabled={!amount || busy}>
              {amount ? `${supportAmountLabel(amount)} · Weiter zur Zahlung` : "Weiter zur Zahlung"}
              <ActionLabel busy={busy}><AtlasIcon name="arrowRight" size={17}/></ActionLabel>
            </button>
          </form>
          <small>Du bestätigst die Zahlung erst bei Stripe.{" "}
            <a target="_blank" rel="noopener noreferrer" href="/datenschutz#unterstuetzung">Datenschutz</a>{" · "}
            <a target="_blank" rel="noopener noreferrer" href="/nutzungsbedingungen#unterstuetzung">Bedingungen</a>
          </small>
        </> : <div role="status" className={styles.result}>
          {view === "checking" && <h2>Zahlung wird geprüft</h2>}
          {view === "cancelled" && <><h2>Vorgang abgebrochen</h2><p>Du kannst jederzeit weiterlernen.</p></>}
          {view === "paid" && <><h2>Vielen Dank!</h2><p>Dein Beitrag von {supportAmountLabel(paid)} ist angekommen. Stripe sendet dir den Beleg per E-Mail.</p></>}
          {view === "pending" && <>
            <h2>Bestätigung ausstehend</h2>
            <p>Bitte zahle nicht nochmals. Prüfe deinen E-Mail-Beleg oder <a href={`mailto:${CONTACT_EMAIL}`}>kontaktiere uns</a>.</p>
            <button type="button" className="btn-secondary" onClick={()=>setView("checking")}>Erneut prüfen</button>
          </>}
          <button type="button" className="btn-primary" onClick={()=>dismiss()}>Weiterlernen</button>
        </div>}
      </div>}
    </AtlasDialog>}
  </>;
}
