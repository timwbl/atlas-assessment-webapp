"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { isChristmasSeason } from "@/lib/christmasSeason";
import styles from "./ChristmasDecorations.module.css";

export function ChristmasGarland() {
  const [visible, setVisible] = useState(false);
  const [lightUp, setLightUp] = useState(false);

  useEffect(() => {
    function updateSeason() {
      setVisible(isChristmasSeason());
    }

    updateSeason();
    document.addEventListener("visibilitychange", updateSeason);
    return () => document.removeEventListener("visibilitychange", updateSeason);
  }, []);

  if (!visible) return null;

  return (
    <Image
      alt=""
      className={lightUp ? `${styles.garland} ${styles.lightUp}` : styles.garland}
      height={182}
      loading="eager"
      onLoad={() => {
        try {
          const key = "atlas-christmas-garland-lit";
          if (window.sessionStorage.getItem(key)) return;
          window.sessionStorage.setItem(key, "true");
          setLightUp(true);
        } catch {
          // The static decoration also works when browser storage is unavailable.
        }
      }}
      src="/assets/christmas/garland.webp"
      unoptimized
      width={840}
    />
  );
}

export function ChristmasPaperStar({ animate }: { animate: boolean }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <span aria-hidden="true" className={styles.paperStar}>
      {[styles.leftFold, styles.rightFold].map((fold) => (
        <Image
          alt=""
          className={animate && loaded ? `${fold} ${styles.unfold}` : fold}
          height={112}
          key={fold}
          loading="eager"
          onLoad={() => setLoaded(true)}
          src="/assets/christmas/paper-star.webp"
          unoptimized
          width={112}
        />
      ))}
    </span>
  );
}
