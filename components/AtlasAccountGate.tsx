"use client";

import { psychologyUser } from "@/lib/studyArea";
import { Pending } from "@/components/ui/Pending";
import { usePathname } from "next/navigation";
import { Fragment, lazy, Suspense, type ReactNode, useEffect, useState } from "react";
import { PLUS_START } from "@/lib/semesterBilling";
import { HOME_SUMMARY } from "@/lib/publicHome";
import { legacySemesterId } from "@/lib/studyProgram";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession, getSupabaseConfig, type CloudUser } from "@/lib/supabaseClient";
import auth from "./AccountEntry.module.css";

const AccountRequired = lazy(()=>import("./AccountRequired"));

const PUBLIC_PATHS = [
  "/auth/callback",
  "/auth/confirm",
  "/auth/reset-password",
  "/datenschutz",
  "/nutzungsbedingungen",
  "/maintenance",
  "/admin"
];

export function AtlasAccountGate({ children, separate }: { children: ReactNode; separate?: ReactNode }) {
  const pathname = usePathname();
  const psychology = pathname === "/psychology" || pathname.startsWith("/psychology/");
  const isPublicPath = pathname === "/downloads/anki" || PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const [checked, setChecked] = useState(false);
  const [user, setUser] = useState<CloudUser | null>(null);

  useEffect(() => {
    // UserStudyProvider validates the same session on mount. Its invalidation
    // event also closes this gate. Do not issue a second auth request here.
    const checkSession=()=>{
      const current=getStoredSession()?.user || null;
      setUser(current);
      setChecked(true);
    };
    const storage=()=>{
      if (getStoredSession()?.user.id!==user?.id) checkSession();
    };
    checkSession();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,checkSession);
    window.addEventListener("storage",storage);
    return ()=>{
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,checkSession);
      window.removeEventListener("storage",storage);
    };
  }, [user?.id]);

  const redirect = psychologyUser(user) && !psychology && !pathname.startsWith("/auth/") &&
    !["/datenschutz", "/nutzungsbedingungen", "/maintenance"].includes(pathname);
  useEffect(() => {
    if (redirect) window.location.replace("/psychology");
  }, [redirect]);
  if (redirect) return null;
  if (isPublicPath && (checked || pathname.startsWith("/auth/") || ["/datenschutz","/nutzungsbedingungen","/maintenance"].includes(pathname))) return children;
  if (!checked) return <AccountGateLoading home={pathname === "/"}
    initialEntry={entryPaths.includes(pathname) || lecturePath.test(pathname)} />;
  if (!user) return <Suspense fallback={<AccountGateLoading home={pathname === "/"}/>}>
    <AccountRequired psychology={psychology}/>
  </Suspense>;
  return <Fragment key={user.id}>{psychology ? separate : children}</Fragment>;
}

// Direct entries can start their normal GET before hydration. The only
// credentialed request goes to the existing same-origin plan endpoint. No
// account data enters the HTML or a URL. Other routes use the usual resolver.
const terms = Object.fromEntries(
  (["year1", "year2", "year3"] as const).flatMap((year) =>
    (["hs", "fs"] as const).map((term) => [year + ":" + term, legacySemesterId(term, year)]),
  ),
);
const entryPaths = ["/","/assessments","/progress","/progress/exams","/train"];
const lecturePath = /^[/](assessment|quiz)[/](assessment_[A-Za-z0-9_-]{1,180})$/;
// Let DNS and TLS overlap the scripts. This hint sends neither a request
// nor account data. It is scoped to the configured public service origin.
const authOrigin = getSupabaseConfig()?.url || "";
const hint = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(authOrigin) ? authOrigin : "";
const startEntry = `try { (() => {
  const path = location.pathname;
  const query = location.search;
  if (window.__atlasTermStart || window.__atlasLaunch || location.hash) return;
  const lecture = ${lecturePath}.exec(path);
  if (lecture && query && !/^[?](mode=(exam|training)|resume=1)$/.test(query)) return;
  if (!lecture && (!${JSON.stringify(entryPaths)}.includes(path) || query)) return;
  const key = "atlas-supabase-session-v1";
  const session = JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key) || "null");
  if (session?.user?.app_metadata?.atlas_area === "psychology") return;
  const owner = session?.user?.id;
  const token = session?.access_token;
  if (typeof token !== "string" || !token || typeof owner !== "string" || !owner) return;
  if (session.expires_at && !(session.expires_at * 1000 > Date.now() + 60000)) return;
  const origin = ${JSON.stringify(hint)};
  if (origin) {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.crossOrigin = "anonymous";
    link.href = origin;
    document.head.appendChild(link);
  }
  const plus = ${process.env.NEXT_PUBLIC_ATLAS_PLUS_PREVIEW === "true"} || Date.now() >= ${PLUS_START};
  if (plus || lecture) {
    const url = plus ? "/api/plus" : "/api/assessments/" + lecture[2] + (lecture[1] === "assessment" ? "?view=menu" : "");
    const headers = plus ? {"Content-Type":"application/json", Authorization:"Bearer " + token} : {"x-atlas-practice-only":"1",Authorization:"Bearer "+token};
    const until = Date.now() + 10000;
    const request = fetch(url, {
      mode:"same-origin", cache:"no-store", redirect:"error", priority:"low", headers, signal:AbortSignal.timeout(20000)
    }).catch(() => null);
    const events = ["pagehide","popstate","${AUTH_SESSION_CHANGED_EVENT}","atlas-altfragen-access-changed","atlas-daily-rounds-changed"];
    const invalidate = () => {
      if (window.__atlasLaunch === take) delete window.__atlasLaunch;
      clearTimeout(timer);
      window.removeEventListener("storage", storage);
      for (const event of events) window.removeEventListener(event, invalidate);
    };
    const storage = e => { if (!e.key || e.key === key) invalidate(); };
    const take = (target, user, access) => {
      if (window.__atlasLaunch !== take) return;
      invalidate();
      if (target !== url || user !== owner || access !== token || Date.now() >= until ||
          path !== location.pathname || query !== location.search || location.hash) return;
      return request;
    };
    const timer = setTimeout(invalidate, 10000);
    window.__atlasLaunch = take;
    window.addEventListener("storage", storage);
    for (const event of events) window.addEventListener(event, invalidate);
  }
  if (lecture) return;
  if (path === "/assessments" && sessionStorage.getItem("atlas:view:" + owner + ":term")) return;
  const profile = session.user.user_metadata?.atlas_study_settings;
  if (!profile || typeof profile.studyYear !== "string") return;
  if (profile.studyYear !== "year4" && typeof profile.semester !== "string") return;
  const semester = profile.studyYear === "year4" ? "EKP" : ${JSON.stringify(terms)}[profile.studyYear + ":" + profile.semester];
  if (!semester) return;
  const request = fetch("/api/assessments/summaries?semester=" + semester,
    { headers:{Authorization:"Bearer "+token}, priority: "low", signal: AbortSignal.timeout(20000) }).catch(() => null);
  const start = window.__atlasTermStart = { path, owner, semester, request };
  setTimeout(() => { if (window.__atlasTermStart === start) delete window.__atlasTermStart; }, 20000);
})() } catch {}`;

function AccountGateLoading({ home, initialEntry = false }: { home: boolean; initialEntry?: boolean }) {
  return (
    <main className={`account-gate account-gate--loading ${auth.boot}`}>
      {initialEntry && <script dangerouslySetInnerHTML={{ __html: startEntry }} />}
      <Pending label="Anmeldung prüfen"/>
      {home && <div className={auth.introduction}>
        <h1>ATLAS</h1>
        <p>{HOME_SUMMARY}</p>
      </div>}
    </main>
  );
}
