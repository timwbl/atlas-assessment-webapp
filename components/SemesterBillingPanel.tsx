"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AtlasIcon } from "@/components/AtlasIcon";
import { formatSemesterEnd } from "@/lib/semesterBilling";
import styles from "./SemesterBillingPanel.module.css";
import { safeReturnPath } from "@/lib/memberAccess";
import { syncMemberSession } from "@/lib/memberSession";
import { ensureSession } from "@/lib/supabaseClient";

type BillingStatus = {
  enabled: true;
  test: boolean;
  label: string;
  accessEndsAt: number;
  priceRappen: number;
  access: "included" | "paid" | "payment_required";
};

async function billingRequest(path: "status" | "checkout") {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte melde dich erneut an.");
  const response = await fetch(`/api/billing/${path}`, {
    method: path === "status" ? "GET" : "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store"
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export function SemesterBillingPanel() {
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [nextPath, setNextPath] = useState("/");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const target = safeReturnPath(params.get("returnTo") || window.sessionStorage.getItem("atlas-semester-return"));
    setNextPath(target.split(/[?#]/)[0] === "/abo" ? "/" : target);
    if (params.get("zahlung") === "erfolg") setMessage("Stripe hat dich zurückgeleitet. ATLAS prüft deine Zahlung.");
    if (params.get("zahlung") === "abgebrochen") setMessage("Der Checkout wurde abgebrochen.");
    void refresh(params.get("zahlung") === "erfolg");
  }, []);

  async function refresh(awaitingPayment = false) {
    setBusy(true);
    try {
      await syncMemberSession();
      for (let attempt = 0; attempt < (awaitingPayment ? 5 : 1); attempt += 1) {
        const status = await billingRequest("status") as BillingStatus;
        setBilling(status);
        if (status.access !== "payment_required") {
          setMessage("");
          return;
        }
        if (awaitingPayment && attempt < 4) await new Promise((resolve) => setTimeout(resolve, 1600));
      }
      if (awaitingPayment) setMessage("Die Zahlungsbestätigung steht noch aus. Du kannst den Status gleich erneut prüfen.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Der Zugangsstatus konnte nicht geladen werden.");
    } finally {
      setBusy(false);
    }
  }

  async function checkout() {
    setBusy(true);
    setMessage("");
    try {
      window.sessionStorage.setItem("atlas-semester-return", nextPath);
      const { url } = await billingRequest("checkout");
      window.location.assign(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Der Checkout konnte nicht geöffnet werden.");
      setBusy(false);
    }
  }

  const endDate = billing ? formatSemesterEnd(billing.accessEndsAt) : "";
  const hasAccess = billing && billing.access !== "payment_required";
  const needsPayment = billing?.access === "payment_required";
  const price = billing ? new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF" })
    .format(billing.priceRappen / 100) : "";

  return (
    <main className={`account-gate ${styles.screen}`} id="top">
      <section className={`account-gate-card ${styles.card}`} aria-labelledby="semester-title" aria-busy={busy}>
        <div className={styles.brand}>
          <Image src="/icons/atlas-192.png" alt="" width={42} height={42} priority />
          <span>ATLAS</span>
        </div>
        <h1 id="semester-title">Semesterzugang</h1>
        {billing?.test && <p className={styles.testMode}>Testmodus · Keine Abbuchung</p>}
        {needsPayment && (
          <>
            <div className={styles.order}>
              <div className={styles.orderHeader}>
                <span>{billing.label}</span>
                <strong>{price}</strong>
              </div>
              <dl className={styles.details}>
                <div><dt>Zugang bis und mit</dt><dd>{endDate}</dd></div>
                <div><dt>Zahlung</dt><dd>Einmalig pro Semester</dd></div>
              </dl>
            </div>
            <button className={`btn-primary ${styles.primary}`} type="button" disabled={busy} onClick={() => void checkout()}>
              <span>{busy ? "Bitte warten …" : "Weiter zur Zahlung"}</span>
              <AtlasIcon name="arrowRight" size={18} aria-hidden />
            </button>
            <p className={styles.stripe}><AtlasIcon name="shield" size={15} aria-hidden /> Apple Pay und Karte über Stripe</p>
          </>
        )}
        {hasAccess && (
          <>
            <div className={styles.access} role="status">
              <span className={styles.accessIcon}><AtlasIcon name="check" size={19} aria-hidden /></span>
              <p>{billing.access === "included" ? "Dein Konto hat kostenlosen Zugang zu ATLAS." : "Dein Semesterzugang ist freigeschaltet."}</p>
            </div>
            <Link className={`btn-primary ${styles.primary}`} href={nextPath}
              onClick={() => window.sessionStorage.removeItem("atlas-semester-return")}>
              <span>Weiterlernen</span>
              <AtlasIcon name="arrowRight" size={18} aria-hidden />
            </Link>
          </>
        )}
        <p className={styles.message} role="status">{message || (!billing && busy ? "Zugang wird geprüft …" : "")}</p>
        {!hasAccess && (!billing || message) && !busy && (
          <button className={`btn-secondary ${styles.retry}`} type="button" onClick={() => void refresh()}>
            Status aktualisieren
          </button>
        )}
        <footer className={styles.footer}>
          <Link href="/nutzungsbedingungen">Nutzungsbedingungen</Link>
          <Link href="/datenschutz">Datenschutz</Link>
        </footer>
      </section>
    </main>
  );
}
