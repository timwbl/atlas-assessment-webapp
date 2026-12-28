"use client";

import { useEffect, useState } from "react";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { syncMemberSession, type MemberStatus } from "@/lib/memberSession";
import { AtlasPlusMark } from "./AtlasPlusMark";
import { MembershipSign } from "./MembershipSign";
import { AtlasLogo } from "./ChristmasDecorations";
import { brandVariant, type BrandVariant } from "@/lib/brandAssets";
import Link from "next/link";
import styles from "./AtlasBrand.module.css";

export function useBrandMember(enabled: boolean) {
  const [member, setMember] = useState<MemberStatus | null>();
  useEffect(() => {
    if (!enabled) {
      setMember(undefined);
      return;
    }
    let active = true;
    let generation = 0;
    let owner = getStoredSession()?.user.id;
    async function refresh() {
      const current = ++generation;
      const id = getStoredSession()?.user.id;
      // Clear the previous account's appearance while the new status is pending.
      if (id !== owner) setMember(undefined);
      owner = id;
      const status = !id && window.location.pathname==="/downloads/anki" ? null : await syncMemberSession().catch(() => null);
      if (active && current === generation && id === getStoredSession()?.user.id) setMember(status);
    }
    function onStorage() {
      if (owner !== getStoredSession()?.user.id) void refresh();
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    window.addEventListener("atlas-membership-changed", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
      window.removeEventListener("atlas-membership-changed", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [enabled]);
  return enabled ? member : undefined;
}

export function AtlasBrand({ inline = false, variant, psychology }: { psychology?: boolean; inline?: boolean; variant?: BrandVariant }) {
  const ownMember = useBrandMember(inline);
  const brand = variant ?? brandVariant(ownMember, false);
  const name = brand === "plus" ? "ATLAS+" : brand === "circle" ? "ATLAS Close-Circle" : "ATLAS";
  return (
    <Link prefetch={false}
      aria-label={psychology ? "ATLAS Psychologie Startseite" : `${name} Startseite`}
      className={`atlas-brand${inline ? " atlas-brand--inline" : ""}${psychology && !inline ? " " + styles.psychology : ""}`}
      href={psychology ? "/psychology" : "/"}
    >
      {psychology && !inline
        ? <span className={styles.mark} aria-hidden="true"><AtlasLogo size={31} className="atlas-brand-logo" /></span>
        : <AtlasLogo size={31} className="atlas-brand-logo" />}
      <span className="atlas-brand-copy">
        <span className="atlas-brand-word">
          {brand === "plus" ? <AtlasPlusMark /> : <>ATLAS<MembershipSign variant={brand} /></>}
        </span>
        {psychology && <span className={`atlas-member-badge ${styles.label}`}>Psychologie</span>}
        {brand === "admin" && <span className="atlas-member-badge atlas-member-badge--admin">ADMIN</span>}
        {brand === "circle" && <span className="atlas-member-badge atlas-member-badge--circle">Close-Circle</span>}
      </span>
    </Link>
  );
}
