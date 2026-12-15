"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ATLAS_LOGO_SRC, type BrandVariant } from "@/lib/brandAssets";
import { MembershipSign } from "./MembershipSign";
import { AtlasPageLoading } from "./AtlasPageLoading";
import styles from "./AtlasTabIntro.module.css";

// Do not key this by account, build or semester. Reloads and sign-ins in the
// same tab must not restart the sequence. Storage can be disabled in private mode.
const KEY = "atlas:tab-intro";
let shownInDocument = false;

function claimTab() {
  if (shownInDocument) return false;
  shownInDocument = true;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, "1");
  } catch { /* In-memory fallback for this document. */ }
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useTabIntro(pathname: string, ready = true) {
  const [page, setPage] = useState<string | null>(null);
  const [resolved, setResolved] = useState(false);
  useLayoutEffect(() => {
    // Browser navigation during the intro must also dismiss it on return.
    setPage(current => current === pathname ? current : null);
    if (!ready) return;
    setResolved(true);
    if (/^\/(admin|auth|maintenance|datenschutz|nutzungsbedingungen|downloads\/anki)(\/|$)/.test(pathname)) return;
    const firstVisit = claimTab();
    // Never delay a running quiz or a return from a payment provider.
    if (firstVisit && !pathname.startsWith("/quiz/") && pathname !== "/abo" &&
        !location.hash.startsWith("#atlas-support=")) setPage(pathname);
  }, [pathname, ready]);
  return { resolved, active: page === pathname, dismiss: () => setPage(null) };
}

type Props = { variant?: BrandVariant; loading?: boolean; dismiss: () => void };

export function AtlasTabIntro({ variant = "standard", loading = false, dismiss }: Props) {
  const plus = variant === "plus";
  const decorated = variant !== "standard";
  const dialog = useRef<HTMLDialogElement>(null);
  const finish = useRef(dismiss);
  useLayoutEffect(() => { finish.current = dismiss; });

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element?.showModal) { finish.current(); return; }
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    // A missing animation event, an unavailable account API or a changed
    // accessibility setting can never leave the app behind a permanent overlay.
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const done = () => finish.current();
    const safety = window.setTimeout(done, loading ? 4000 : 7000);
    motion.addEventListener("change", done);
    window.addEventListener("pagehide", done);
    return () => {
      window.clearTimeout(safety);
      motion.removeEventListener("change", done);
      window.removeEventListener("pagehide", done);
    };
  }, [loading]);

  return (
    <dialog ref={dialog} className={styles.screen} aria-label={plus ? "ATLAS+" : variant === "circle" ? "ATLAS Close-Circle" : "ATLAS"}
      onCancel={dismiss} onAnimationEnd={event => {
        if (event.target === event.currentTarget && !loading) dismiss();
      }} data-ready={!loading} data-variant={variant}>
      {loading ? <div className={styles.waiting}><AtlasPageLoading /></div> : (
        <>
          <div className={styles.stage} data-decorated={decorated} aria-hidden="true">
            <div className={styles.symbol}>
              <Image src={ATLAS_LOGO_SRC} alt="" width={560} height={560} unoptimized priority />
            </div>
            <div className={styles.letters}><span /></div>
            {plus && <div className={styles.plus}><span /><span /></div>}
            <MembershipSign variant={variant} intro />
            {variant === "circle" && <span className={styles.caption}>Close-Circle</span>}
            {variant === "admin" && <span className={`${styles.caption} ${styles.admin}`}>ADMIN</span>}
          </div>
          <div className={styles.shimmer} aria-hidden="true"><AtlasPageLoading /></div>
        </>
      )}
      <button className={styles.skip} type="button" onClick={dismiss}>
        <span>Überspringen</span>
      </button>
    </dialog>
  );
}
