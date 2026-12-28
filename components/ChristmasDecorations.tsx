"use client";

/* eslint-disable @next/next/no-img-element -- These fixed-size SVGs are served as-is. */
import { useContext, useState, useSyncExternalStore } from "react";
import { ATLAS_LOGO_SRC, PSYCHOLOGY_LOGO_SRC } from "@/lib/brandAssets";
import { isChristmasSeason } from "@/lib/christmasSeason";
import { BrandContext } from "./BrandContext";
import styles from "./ChristmasDecorations.module.css";

function subscribeToSeason(refresh: () => void) {
  const timer = window.setInterval(refresh, 60_000);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", refresh);
  };
}

function useChristmasSeason() {
  return useSyncExternalStore(subscribeToSeason, isChristmasSeason, () => false);
}

type LogoProps = {
  size: number;
  alt?: string;
  priority?: boolean;
  psychology?: boolean;
  className?: string;
};

export function AtlasLogo({ size, alt = "", priority = false, psychology = false, className }: LogoProps) {
  const christmas = useChristmasSeason();
  const { variant } = useContext(BrandContext);
  const Mark = psychology ? "picture" : "span";
  const src = psychology ? PSYCHOLOGY_LOGO_SRC : variant === "heart" ? "/atlas-logo-pink.svg" : ATLAS_LOGO_SRC;
  return (
    <Mark className={styles.mark} data-christmas={christmas || undefined}>
      {psychology && <source media="(prefers-color-scheme: dark)" srcSet="/atlas-logo-green-dark.svg" />}
      <img src={src} alt={alt} width={size} height={size}
        decoding="async" fetchPriority={priority ? "high" : undefined} loading={priority ? "eager" : "lazy"} className={className} />
    </Mark>
  );
}

export function ChristmasGarland({ accent, preview = false }: { accent: "gold" | "pink"; preview?: boolean }) {
  const visible = useChristmasSeason();
  const [lightUp, setLightUp] = useState(false);

  if (!visible) return null;

  return (
    <img
      alt=""
      className={lightUp ? `${styles.garland} ${styles.lightUp}` : styles.garland}
      height={74}
      decoding="async"
      loading="eager"
      onLoad={() => {
        if (preview) return;
        try {
          const key = "atlas-christmas-garland-lit";
          if (window.sessionStorage.getItem(key)) return;
          window.sessionStorage.setItem(key, "true");
          setLightUp(true);
        } catch {
          // The static decoration also works when browser storage is unavailable.
        }
      }}
      src={accent === "pink" ? "/assets/christmas/garland-pink.svg" : "/assets/christmas/garland.svg"}
      width={420}
    />
  );
}
