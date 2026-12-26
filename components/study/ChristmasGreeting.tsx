"use client";

/* eslint-disable @next/next/no-img-element -- The seasonal WebP is already compressed and served as-is. */
import { useContext, useEffect, useState } from "react";
import { AtlasIcon } from "../AtlasIcon";
import { BrandContext } from "../BrandContext";
import { AtlasLogo } from "../ChristmasDecorations";
import { AtlasDialog } from "../ui/AtlasDialog";
import styles from "./ChristmasGreeting.module.css";

// One Christmas Eve in Bern, independent of the device's time zone.
const start = Date.parse("2026-12-24T00:00:00+01:00");
const end = Date.parse("2026-12-25T00:00:00+01:00");
const shown = new Set<string>();
export const greetingVisit = new Map<string,number>();

export function ChristmasGreeting({ account }: { account: string }) {
  const { variant } = useContext(BrandContext);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (Date.now() >= end) return;
    const key = `atlas:christmas:2026:${account}`;
    let timer: number;
    function check() {
      window.clearTimeout(timer);
      const now = Date.now();
      if (now >= end) {
        setOpen(false);
        return;
      }
      // Also cover dashboards left open overnight or restored from sleep.
      const next = now < start ? start : end;
      timer = window.setTimeout(check, Math.min(next - now, 2_147_483_647));
      if (now < start || document.hidden || shown.has(account) || document.querySelector("dialog[open]")) return;
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch { /* Keep the once-per-tab fallback when storage is unavailable. */ }
      greetingVisit.set(account, Date.now());
      shown.add(account);
      setOpen(true);
    }
    check();
    document.addEventListener("visibilitychange", check);
    document.addEventListener("close", check, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      document.removeEventListener("close", check, true);
    };
  }, [account]);

  if (!open) return null;
  return (
    <AtlasDialog className={styles.card} label="Frohe Weihnachten!" onDismiss={() => setOpen(false)}>
      {dismiss => (
        <>
          <div className={styles.scene}>
            <img src="/assets/christmas/bern-2026.webp" alt="" width={1408} height={640} loading="eager" decoding="async" />
          </div>
          <div className={styles.letter}>
            <h2>Frohe Weihnachten!</h2>
            <p>Mailänderli oder Zimtsterne?<br />Heute sind beide Antworten richtig.</p>
            <p>Ich wünsche dir und deinen Liebsten wunderschöne und erholsame Festtage!</p>
            <div className={styles.signature}>
              <AtlasLogo size={26} />
              {variant === "heart"
                ? <>Tim<AtlasIcon name="heart" size={16} fill="currentColor" className={styles.heart} /></>
                : "Tim von ATLAS"}
            </div>
            <button type="button" className="btn-primary" onClick={dismiss}>
              <AtlasIcon name="heart" size={18} />Danke, dir auch!
            </button>
          </div>
          <button type="button" className={styles.close} aria-label="Schliessen" onClick={dismiss}>
            <AtlasIcon name="x" size={18} />
          </button>
        </>
      )}
    </AtlasDialog>
  );
}
