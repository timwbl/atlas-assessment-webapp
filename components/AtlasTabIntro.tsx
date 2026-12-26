"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { AtlasLogo } from "./ChristmasDecorations";
import type { BrandVariant } from "@/lib/brandAssets";
import { MembershipSign } from "./MembershipSign";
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
  } catch {
    /* In-memory fallback for this document. */
  }
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Keep the dashboard mounted. Consume the invitation on a direct quiz link
// too, so going back to the library never inserts a splash halfway through.
export function useTabIntro(pathname: string, ready: boolean) {
  const [page, setPage] = useState<string | null>(null);
  const claimed = useRef(false);
  const dismiss = useCallback(() => setPage(null), []);
  useLayoutEffect(() => {
    if (claimed.current) return;
    if (/^\/(admin|auth|maintenance|datenschutz|nutzungsbedingungen|downloads\/anki)(\/|$)/.test(pathname)) return;
    claimed.current = true;
    if (
      !claimTab() ||
      pathname.startsWith("/quiz/") ||
      pathname === "/abo" ||
      location.hash.startsWith("#atlas-support=") ||
      document.hidden
    )
      return;
    setPage(pathname);
  }, [pathname]);

  useLayoutEffect(() => {
    if (!page) return;
    if (page !== pathname) {
      dismiss();
      return;
    }
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Never replay after a delayed response, stalled request or restored tab.
    const safety = window.setTimeout(dismiss, ready ? 2100 : 900);
    // A tap belongs to the cover until the click completes. Removing it on
    // touchstart can activate an as-yet unseen link in mobile Safari.
    const events = ["wheel", "keydown", "pagehide", "blur", "visibilitychange"];
    for (const name of events) window.addEventListener(name, dismiss, { capture: true, passive: true });
    motion.addEventListener("change", dismiss);
    return () => {
      window.clearTimeout(safety);
      for (const name of events) window.removeEventListener(name, dismiss, true);
      motion.removeEventListener("change", dismiss);
    };
  }, [page, pathname, ready, dismiss]);

  return { active: page === pathname, dismiss };
}

export function AtlasTabIntro({
  variant,
  ready,
  dismiss,
}: {
  variant: BrandVariant;
  ready: boolean;
  dismiss: () => void;
}) {
  const plus = variant === "plus";
  const decorated = plus || variant === "heart" || variant === "circle";
  return (
    <div
      className={styles.screen}
      data-atlas-intro=""
      data-ready={ready}
      data-variant={ready ? variant : undefined}
      aria-hidden="true"
      onClick={dismiss}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && ready) dismiss();
      }}
    >
      {ready && (
        <div className={styles.stage} data-decorated={decorated} aria-hidden="true">
          <div className={styles.symbol}>
            <AtlasLogo size={560} priority />
          </div>
          <div className={styles.letters}>
            <span />
          </div>
          {plus && (
            <div className={styles.plus}>
              <span />
              <span />
            </div>
          )}
          <MembershipSign variant={variant} intro />
          {variant === "circle" && <span className={styles.caption}>Close-Circle</span>}
          {variant === "admin" && (
            <span className={`${styles.caption} ${styles.admin}`}>
              ADMIN
              <svg aria-hidden="true" viewBox="0 0 160 32" fill="none">
                <path
                  d="M1.5 17H25C30 17 30 13 35 13S40 17 45 17H55L59 20L65 2L71 29L76 17H91C99 17 101 9 109 9S119 17 127 17H158.5"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
