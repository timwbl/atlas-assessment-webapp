"use client";

import { useEffect, useState } from "react";
import { dealRequest, notifyPurchase } from "@/lib/christmasClient";
import type { DealStatus } from "@/lib/christmasOffer";
import styles from "./ChristmasDeal.module.css";

export function ChristmasReceipt({account}:{account:string}) {
  const [status,setStatus]=useState<DealStatus>();
  const [message,setMessage]=useState("");
  useEffect(()=>{
    let active=true,timer=0,tries=0;
    const params=new URLSearchParams(window.location.search);
    const checking=params.get("fs27")==="pruefen", cancel=params.get("fs27")==="abbruch";
    if (checking) setMessage("ATLAS prüft deine Zahlung …");
    async function check() {
      try {
        const result=await dealRequest(account,cancel && !tries ? {action:"cancel",attempt:params.get("attempt")} : undefined);
        if (!active) return;
        setStatus(result);
        if (result.receipt==="paid" || result.receipt==="refunded") {
          notifyPurchase(account);
          setMessage("");
        } else if (checking || result.receipt==="processing") {
          if (++tries<7) timer=window.setTimeout(check,2000);
          else setMessage("Die Zahlungsbestätigung steht noch aus. Bitte prüfe dein Profil später erneut.");
        } else if (cancel) setMessage("Checkout abgebrochen. Es wurde kein Zugang freigeschaltet.");
      } catch {
        if (active && (checking || cancel)) setMessage("Zahlungsstatus unklar. Bitte lade das Profil erneut.");
      }
    }
    void check();
    return ()=>{active=false;window.clearTimeout(timer);};
  },[account]);
  if (status?.receipt==="paid" || status?.receipt==="refunded") {
    return <div role="status" className={styles.receipt}>
      <strong>ATLAS+ · Frühlingssemester 2027</strong>
      <span>CHF 4.– bezahlt{status.receipt==="refunded"?" · Vollständig erstattet":status.returned?
        ` · CHF ${(status.returned/100).toFixed(2)} erstattet`:""}</span>
      {status.receipt==="paid" && <span>Gültig vom 1. Februar bis 31. August 2027 · Kein Abo</span>}
    </div>;
  }
  return message ? <div role="status" className={styles.receipt}>{message}</div> : null;
}
