"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { AccessContent, useAccessPlan } from "./PlusAccess";
import { SupportAtlas } from "./SupportAtlas";
import { AdminShortcut } from "./AdminShortcut";
import { brandVariant } from "@/lib/brandAssets";
import { AtlasBrand, useBrandMember } from "./AtlasBrand";
import { BrandContext } from "./BrandContext";
import { AtlasTabIntro, useTabIntro } from "./AtlasTabIntro";
import { MainNav } from "./MainNav";
import { MobileNav } from "./MobileNav";
import { ServiceWorkerRegistration } from "./ServiceWorkerRegistration";
import { APP_VERSION } from "@/lib/appVersion";
import { StudyPrompts } from "./study/StudyPrompts";
import { ActivityBridge } from "./ActivityBridge";
import { CloudProgressSync } from "./CloudProgressSync";
import { AtlasIcon } from "./AtlasIcon";
import { ASSESSMENT_ROUTE_CONTEXT_CHANGED_EVENT, type AssessmentRouteContext } from "@/lib/assessmentRouteContext";

const SIDEBAR_COLLAPSED_KEY = "atlas:sidebar-collapsed:v1";
const APP_VERSION_KEY = "atlas:last-app-version";
const APP_REFRESH_KEY = `atlas:version-refresh:${APP_VERSION}`;

const AccountMenu = dynamic(
  () => import("./AccountMenu").then((module) => module.AccountMenu),
  { ssr: false }
);

export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // A fresh browser document owns one set of entrance animations. Neither
  // client navigation nor session refresh should replay a dashboard sweep.
  const initialPage=useRef<string | null>(pathname);
  const [entryRings]=useState(()=>new Set<string>());
  useLayoutEffect(()=>{ if (initialPage.current!==pathname) initialPage.current=null; },[pathname]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean | null>(null);
  const isAltfragenContext = useAltfragenRouteContext(pathname);
  const plan = useAccessPlan(pathname);
  const [versionReady, setVersionReady] = useState(false);
  const isAuth = pathname.startsWith("/auth/");
  const intro = useTabIntro(pathname, versionReady);
  const member = useBrandMember(!/^\/(admin|auth|datenschutz|nutzungsbedingungen|maintenance)(\/|$)/.test(pathname));
  const variant = brandVariant(member, plan.mode === "plus");

  // Root tokens also reach dialogs and menus rendered through portals.
  useLayoutEffect(() => {
    if (variant !== "heart") return;
    const root = document.documentElement;
    root.dataset.atlasAccent = "pink";
    return () => { delete root.dataset.atlasAccent; };
  }, [variant]);

  useEffect(() => {
    const stored = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    setSidebarCollapsed(stored === "true");
  }, []);

  useLayoutEffect(() => {
    // Never reload a confirmation or recovery link while it is being consumed.
    if (isAuth) return;
    try {
      const storedVersion = window.localStorage.getItem(APP_VERSION_KEY);
      if (storedVersion !== APP_VERSION) window.localStorage.setItem(APP_VERSION_KEY, APP_VERSION);
      if (!storedVersion || storedVersion === APP_VERSION || window.sessionStorage.getItem(APP_REFRESH_KEY) === "true") {
        setVersionReady(true);
        return;
      }
      window.sessionStorage.setItem(APP_REFRESH_KEY, "true");
    } catch {
      setVersionReady(true);
      return;
    }
    const cleanup = async () => {
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith("atlas-")).map((key) => window.caches.delete(key)));
      }
      if ("serviceWorker" in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister().catch(() => false)));
      }
    };
    // Keep a stalled cache or worker operation from blocking the launch screen.
    const reload = () => {
      const url = new URL(window.location.href);
      url.searchParams.set("atlas-refresh", APP_VERSION);
      window.location.replace(url.toString());
    };
    const fallback = window.setTimeout(reload, 2500);
    let cancelled = false;
    const finish = () => {
      window.clearTimeout(fallback);
      if (!cancelled) reload();
    };
    void cleanup().then(finish, finish);
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, [isAuth]);

  useEffect(() => {
    if (sidebarCollapsed === null) return;
    document.body.classList.toggle("atlas-sidebar-collapsed", sidebarCollapsed);
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed));
    return () => document.body.classList.remove("atlas-sidebar-collapsed");
  }, [sidebarCollapsed]);

  if (["/maintenance", "/datenschutz", "/nutzungsbedingungen"].includes(pathname)) return children;
  if (pathname.startsWith("/admin") || isAuth) {
    return <><ServiceWorkerRegistration />{children}</>;
  }
  // A version refresh can span several frames. Mount the dashboard only
  // once the tab has decided whether to open the full-screen intro.
  if (!versionReady || !intro.resolved) return <div className="atlas-launch-surface" role="status" aria-label="ATLAS lädt" />;
  const isQuiz = pathname.startsWith("/quiz/");

  return (
    <BrandContext.Provider value={{ variant, plan, introActive: intro.active, entryRings: initialPage.current===pathname ? entryRings : undefined }}>
      <ServiceWorkerRegistration />
      <CloudProgressSync />
      {process.env.NEXT_PUBLIC_ATLAS_ACTIVITY === "1" && <ActivityBridge path={pathname} />}
      <a className="atlas-skip-link" href="#top" onClick={skipToContent}>Zum Inhalt springen</a>
      {!isQuiz && (
        <>
          <MainNav free={plan.mode==="free"} locked={plan.mode==="free" || (plan.mode==="plus" && !plan.approved)} isAltfragenContext={isAltfragenContext} pathname={pathname} />
          <AppTopbar
            collapsed={sidebarCollapsed === true}
            isAltfragenContext={isAltfragenContext}
            onToggleSidebar={() => setSidebarCollapsed((current) => !current)}
            pathname={pathname}
          />
          <MobileNav isAltfragenContext={isAltfragenContext} pathname={pathname} />
        </>
      )}
      <div className="atlas-account-chrome">
        <AtlasBrand variant={variant} />
        {!isQuiz && pathname !== "/abo" && <SupportAtlas showTrigger={member?.role === "student"} />}
        {!isQuiz && <AdminShortcut admin={member?.role === "admin"} />}
        <AccountMenu />
      </div>
      {intro.active && <AtlasTabIntro variant={variant} loading={member === undefined || plan.mode === "loading"} dismiss={intro.dismiss} />}
      {versionReady && !intro.active && <StudyPrompts />}
      <AccessContent plan={plan}>{children}</AccessContent>
      {!isQuiz && (
        <footer className="atlas-footer">
          <span>ATLAS {APP_VERSION}</span>
          <Link href="/datenschutz">Datenschutz</Link>
          <Link href="/nutzungsbedingungen">Nutzungsbedingungen</Link>
          <span>© Tim Weibel</span>
        </footer>
      )}
    </BrandContext.Provider>
  );
}

function useAltfragenRouteContext(pathname: string): boolean {
  const [assessmentContext, setAssessmentContext] = useState<AssessmentRouteContext | null>(null);

  useEffect(() => {
    if (!pathname.startsWith("/assessment/")) {
      setAssessmentContext(null);
      return;
    }

    const params = new URLSearchParams(window.location.search);
    setAssessmentContext(params.get("origin") === "altfragen" || params.get("from") === "altfragen" ? "altfragen" : null);

    function handleAssessmentContext(event: Event) {
      const area = (event as CustomEvent<{ area?: AssessmentRouteContext }>).detail?.area;
      if (area === "altfragen" || area === "assessments") setAssessmentContext(area);
    }

    window.addEventListener(ASSESSMENT_ROUTE_CONTEXT_CHANGED_EVENT, handleAssessmentContext);
    return () => window.removeEventListener(ASSESSMENT_ROUTE_CONTEXT_CHANGED_EVENT, handleAssessmentContext);
  }, [pathname]);

  return assessmentContext === "altfragen";
}

function AppTopbar({
  collapsed,
  isAltfragenContext,
  onToggleSidebar,
  pathname
}: {
  collapsed: boolean;
  isAltfragenContext: boolean;
  onToggleSidebar: () => void;
  pathname: string;
}) {
  const label = topbarLabel(pathname, isAltfragenContext);
  return (
    <header className="app-topbar" aria-label="Aktueller Bereich">
      <div className="app-topbar-title">
        <button
          aria-label={collapsed ? "Sidebar einblenden" : "Sidebar ausblenden"}
          aria-controls="atlas-main-nav"
          aria-expanded={!collapsed}
          className="app-sidebar-toggle"
          onClick={onToggleSidebar}
          type="button"
        >
          <AtlasIcon name="sidebar" />
        </button>
        <span>{label}</span>
      </div>
    </header>
  );
}

function topbarLabel(pathname: string, isAltfragenContext: boolean): string {
  if (pathname === "/") return "Übersicht";
  if (pathname.startsWith("/assessment/") && isAltfragenContext) return "Altfragen";
  if (pathname.startsWith("/assessments") || pathname.startsWith("/assessment/") || pathname.startsWith("/blocks/")) {
    return "Übungen";
  }
  if (pathname.startsWith("/train")) return "Trainieren";
  if (pathname.startsWith("/progress")) return "Lernfortschritt";
  if (pathname === "/downloads/anki") return "Anki-Stapel";
  if (pathname.startsWith("/downloads")) return "Zusammenfassungen";
  if (pathname.startsWith("/altfragen")) return "Altfragen";
  if (pathname.startsWith("/settings")) return "Einstellungen";
  if (pathname.startsWith("/datenschutz")) return "Datenschutz";
  if (pathname.startsWith("/nutzungsbedingungen")) return "Nutzungsbedingungen";
  return "ATLAS";
}

function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  const main = Array.from(document.querySelectorAll("main")).find((element) => element.getClientRects().length);
  if (!main) return;
  event.preventDefault();
  main.tabIndex = -1;
  main.focus({ preventScroll: true });
  main.scrollIntoView({ block: "start" });
}
