"use client";

import { createContext, useEffect, useState } from "react";
import { AUTH_SESSION_CHANGED_EVENT } from "@/lib/supabaseClient";
import { syncMemberSession, type MemberStatus } from "@/lib/memberSession";
import type { Plan } from "@/lib/plusClient";
import { AtlasPlusMark } from "./AtlasPlusMark";
import { MembershipSign } from "./MembershipSign";
import { AtlasLogo } from "./ChristmasDecorations";
import { brandVariant, type BrandVariant } from "@/lib/brandAssets";
import Link from "next/link";

export const BrandContext = createContext<{ variant: BrandVariant; plan: Plan; introActive?: boolean; entryRings?: Set<string> }>({
  variant: "standard", plan: { mode: "loading" }
});

export function useBrandMember(enabled: boolean) {
  const [member, setMember] = useState<MemberStatus | null>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      const status = await syncMemberSession().catch(() => null);
      if (active && current === generation) setMember(status);
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
    window.addEventListener("atlas-membership-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, refresh);
      window.removeEventListener("atlas-membership-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  return member;
}

export function AtlasBrand({ inline = false, variant }: { inline?: boolean; variant?: BrandVariant }) {
  const ownMember = useBrandMember(inline);
  const brand = variant ?? brandVariant(ownMember, false);
  const name = brand === "plus" ? "ATLAS+" : brand === "circle" ? "ATLAS Close-Circle" : "ATLAS";
  return (
    <Link
      aria-label={`${name} Startseite`}
      className={`atlas-brand${inline ? " atlas-brand--inline" : ""}`}
      href="/"
    >
      <AtlasLogo size={31} className="atlas-brand-logo" />
      <span className="atlas-brand-copy">
        <span className="atlas-brand-word">
          {brand === "plus" ? <AtlasPlusMark /> : <>ATLAS<MembershipSign variant={brand} /></>}
        </span>
        {brand === "admin" && <span className="atlas-member-badge atlas-member-badge--admin">ADMIN</span>}
        {brand === "circle" && <span className="atlas-member-badge atlas-member-badge--circle">Close-Circle</span>}
      </span>
    </Link>
  );
}
