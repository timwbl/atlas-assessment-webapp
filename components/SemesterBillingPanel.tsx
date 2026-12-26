"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AtlasPlusMark } from "./AtlasPlusMark";
import { quotasChanged } from "@/lib/plusClient";
import { AtlasIcon } from "@/components/AtlasIcon";
import { CONTACT_EMAIL, PROVIDER, TERMS_VERSION } from "@/lib/legal";
import { formatSemesterEnd, type checkoutOffer } from "@/lib/semesterBilling";
import styles from "./SemesterBillingPanel.module.css";
import type { SemesterAccess } from "@/lib/semesterAccess";
import { safeReturnPath } from "@/lib/memberAccess";
import { syncMemberSession } from "@/lib/memberSession";
import { ensureSession } from "@/lib/supabaseClient";

type BillingStatus = ReturnType<typeof checkoutOffer> & {
  enabled: true;
  receiptEmail: string | null;
  contactAddress: string;
  access: SemesterAccess;
};

async function billingRequest(path: "status" | "checkout", order?: BillingStatus) {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte melde dich erneut an.");
  const response = await fetch(`/api/billing/${path}`, {
    method: path === "status" ? "GET" : "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, ...(order ? { "Content-Type": "application/json" } : {}) },
    body: order ? JSON.stringify({
      accepted: true, termsVersion: TERMS_VERSION, receiptEmail: order.receiptEmail,
      semesterId: order.semesterId, accessEndsAt: order.accessEndsAt, priceRappen: order.priceRappen, test: order.test
    }) : undefined,
    cache: "no-store"
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  if (path === "status" && !data.enabled) throw new Error("Der Semesterkauf ist derzeit deaktiviert.");
  if (path === "status" && data.termsVersion !== TERMS_VERSION) throw new Error("Die Bedingungen wurden aktualisiert. Bitte lade die Seite neu.");
  return data;
}

export function SemesterBillingPanel() {
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [nextPath, setNextPath] = useState("/");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const target = safeReturnPath(params.get("returnTo") || window.sessionStorage.getItem("atlas-semester-return"));
    setNextPath(target.split(/[?#]/)[0] === "/abo" ? "/" : target);
    if (params.get("zahlung") === "erfolg") setMessage("Stripe hat dich zurückgeleitet. ATLAS prüft deine Zahlung.");
    void refresh(params.get("zahlung") === "erfolg");
    if (params.get("zahlung") === "abgebrochen") setMessage("Der Checkout wurde abgebrochen.");
  }, []);

  async function refresh(awaitingPayment = false) {
    setAccepted(false);
    setBilling(null);
    if (!awaitingPayment) setMessage("");
    setBusy(true);
    try {
      // The status endpoint verifies the bearer session independently
      // of the membership cookie. Wait for both before offering checkout.
      for (let attempt = 0; attempt < (awaitingPayment ? 5 : 1); attempt += 1) {
        const [status] = await Promise.all([
          billingRequest("status") as Promise<BillingStatus>,
          attempt === 0 ? syncMemberSession() : null
        ]);
        setBilling(status);
        if (status.access !== "payment_required") {
          if (status.access === "paid" || status.access === "granted") window.dispatchEvent(new Event(quotasChanged));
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
    if (!accepted || !billing?.receiptEmail || busy || billing.access !== "payment_required") return;
    setBusy(true);
    setMessage("");
    try {
      window.sessionStorage.setItem("atlas-semester-return", nextPath);
      const { url } = await billingRequest("checkout", billing);
      window.location.assign(url);
    } catch (error) {
      setAccepted(false);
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
          <AtlasPlusMark reveal />
        </div>
        <h1 id="semester-title">ATLAS+ · Semesterzugang</h1>
        {billing?.test && <p className={styles.testMode}>Testmodus · Keine Abbuchung</p>}
        {needsPayment && (
          <>
            <div className={styles.order}>
              <div className={styles.orderHeader}>
                <span>{billing.label} · Gesamtpreis</span>
                <strong>{price}</strong>
              </div>
              <dl className={styles.details}>
                <div><dt>Zugang bis und mit</dt><dd>{endDate}</dd></div>
                <div><dt>Zahlung</dt><dd>Einmalig pro Semester</dd></div>
              </dl>
            </div>
            <div className={styles.review}>
              <p>{PROVIDER}{billing.contactAddress && ` · ${billing.contactAddress}`}<br/>
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
              <p>Unbegrenzte Übungen, Prüfungsmodus und gezielte Wiederholungen. Keine automatische Verlängerung. Altfragen und geschützte Selbsttests erfordern eine separate Freigabe.</p>
              <p>{billing.receiptEmail ? <>Zugang und Beleg für <strong>{billing.receiptEmail}</strong>. Bei falschen Angaben bitte abbrechen und das Konto prüfen.</> : "Bestätige zuerst deine Konto-E-Mail-Adresse."}</p>
              <p>Du kannst deine Zahlungsangaben bei Stripe korrigieren. Erst dort bestätigst du die kostenpflichtige Bestellung.{" "}
                <a href="/datenschutz#zahlungen" target="_blank" rel="noopener noreferrer">Datenschutz bei Zahlungen</a></p>
              <label>
                <input type="checkbox" checked={accepted} disabled={busy || !billing.receiptEmail}
                  onChange={event => setAccepted(event.currentTarget.checked)}/>
                <span>Ich akzeptiere die <a href="/nutzungsbedingungen#semesterzugang" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a> für diesen Semesterzugang.</span>
              </label>
            </div>
            <button className={`btn-primary ${styles.primary}`} type="button" aria-busy={busy} disabled={busy || !accepted || !billing.receiptEmail} onClick={() => void checkout()}>
              <span><ActionLabel busy={busy}>Weiter zu Stripe</ActionLabel></span>
              <AtlasIcon name="arrowRight" size={18} aria-hidden />
            </button>
            <p className={styles.stripe}><AtlasIcon name="shield" size={15} aria-hidden /> Karte oder Apple Pay, falls verfügbar</p>
          </>
        )}
        {hasAccess && (
          <>
            <div className={styles.access} role="status">
              <span className={styles.accessIcon}><AtlasIcon name="check" size={19} aria-hidden /></span>
              <p>{billing.access === "granted" ? "ATLAS+ ist für dein Konto kostenlos freigeschaltet." :
                billing.access === "included" ? "Dein Konto hat kostenlosen Zugang zu ATLAS." : "Dein Semesterzugang ist freigeschaltet."}</p>
            </div>
            <Link className={`btn-primary ${styles.primary}`} href={nextPath}
              onClick={() => window.sessionStorage.removeItem("atlas-semester-return")}>
              <span>Weiterlernen</span>
              <AtlasIcon name="arrowRight" size={18} aria-hidden />
            </Link>
          </>
        )}
        <p className={styles.message} role="status">{message || (!billing && busy ? <Pending label="Zugang prüfen" withinStatus/> : "")}</p>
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
