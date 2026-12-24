"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AtlasIcon, type AtlasIconName } from "@/components/AtlasIcon";
import { AtlasBrand } from "@/components/AtlasBrand";
import { AdminDashboard } from "./AdminDashboard";
import { AdminContentBoundary } from "./AdminContentBoundary";
import styles from "./AdminConsole.module.css";

export type AdminView =
  | "overview"
  | "requests"
  | "assessments"
  | "altfragen"
  | "quality"
  | "recommendations"
  | "reports"
  | "reviews"
  | "downloads"
  | "users"
  | "settings";

const AdminEditor = dynamic(
  () => import("@/components/AdminEditor").then((module) => module.AdminEditor),
  { loading: AdminLoading }
);
const AdminAltfragenRequests = dynamic(
  () => import("@/components/AdminAltfragenRequests").then((module) => module.AdminAltfragenRequests),
  { loading: AdminLoading }
);
const AdminReports = dynamic(
  () => import("@/components/QuestionReports").then((module) => module.AdminReports),
  { loading: AdminLoading }
);
const AdminAssessmentReviews = dynamic(
  () => import("@/components/AdminAssessmentReviews").then((module) => module.AdminAssessmentReviews),
  { loading: AdminLoading }
);
const AdminQuestionQualityReport = dynamic(
  () => import("./AdminQuestionQualityReport").then((module) => module.AdminQuestionQualityReport),
  { loading: AdminLoading }
);
const AdminBlockRecommendations = dynamic(
  () => import("@/components/AdminBlockRecommendations").then((module) => module.AdminBlockRecommendations),
  { loading: AdminLoading }
);
const AdminDownloadsManager = dynamic(
  () => import("@/components/AdminDownloadsManager").then((module) => module.AdminDownloadsManager),
  { loading: AdminLoading }
);
const AdminProgressDashboard = dynamic(
  () => import("@/components/AdminProgressDashboard").then((module) => module.AdminProgressDashboard),
  { loading: AdminLoading }
);
const AdminSystemSettings = dynamic(
  () => import("./AdminSystemSettings").then((module) => module.AdminSystemSettings),
  { loading: AdminLoading }
);

const NAV_GROUPS: Array<{ label: string; items: Array<{ id: AdminView; label: string; icon: AtlasIconName }> }> = [
  { label: "Verwaltung", items: [
    { id: "overview", label: "Übersicht", icon: "dashboard" },
    { id: "users", label: "Nutzer:innen", icon: "people" },
    { id: "requests", label: "Altfragen-Anfragen", icon: "shield" },
    { id: "reviews", label: "Kommentare", icon: "psychosocial" }
  ] },
  { label: "Lerninhalte", items: [
    { id: "assessments", label: "Übungen", icon: "book" },
    { id: "altfragen", label: "Altfragen", icon: "archive" },
    { id: "reports", label: "Fragenmeldungen", icon: "clipboard" },
    { id: "quality", label: "Fragenqualität", icon: "checklist" },
    { id: "recommendations", label: "Empfehlungen", icon: "star" },
    { id: "downloads", label: "Downloads", icon: "folder" }
  ] },
  { label: "Betrieb", items: [{ id: "settings", label: "System", icon: "settings" }] }
];

const NAV_ITEMS = NAV_GROUPS.flatMap(({ items }) => items);

export function AdminWorkspace() {
  const [view, setView] = useState<AdminView>("overview");
  const [locking, setLocking] = useState(false);

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.slice(1);
      if (hash.startsWith("users/")) setView("users");
      else if (hash.startsWith("altfragen-request")) setView("requests");
      else if (NAV_ITEMS.some((item) => item.id === hash)) setView(hash as AdminView);
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  const active = NAV_ITEMS.find((item) => item.id === view) || NAV_ITEMS[0];
  const navigate = useCallback((next: AdminView) => {
    setView(next);
    window.history.replaceState(null, "", `#${next}`);
    if (next==="users") window.dispatchEvent(new Event("hashchange"));
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  async function lockAdmin() {
    setLocking(true);
    await fetch("/api/admin/access", { method: "DELETE" }).catch(() => undefined);
    window.location.assign("/");
  }

  return (
    <main className={`admin-shell ${styles.workspace} ${view==="users" ? styles.userWorkspace : ""}`}>
      <header className={`admin-topbar ${styles.topbar}`}>
        <div>
          <AtlasBrand inline />
          <h1>{active.label}{view==="users" && <span className={styles.adminSelect}>
            <AtlasIcon name="chevronDown" size={20}/>
            <select aria-label="Admin-Bereich" value={view} onChange={event=>navigate(event.target.value as AdminView)}>
              {NAV_GROUPS.map(group=><optgroup key={group.label} label={group.label}>
                {group.items.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
              </optgroup>)}
            </select>
          </span>}</h1>
        </div>
        <div className="admin-topbar-actions">
          <Link className="btn-secondary" href="/">Zur App</Link>
          <button className="btn-secondary" disabled={locking} onClick={() => void lockAdmin()} type="button">
            {locking ? "Sperrt…" : "Admin sperren"}
          </button>
        </div>
      </header>

      <div className={`admin-layout ${styles.layout}`}>
        <nav className={`admin-navigation ${styles.navigation}`} aria-label="Admin-Navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className={styles.navGroup}>
              <h2>{group.label}</h2>
              {group.items.map((item) => (
                <button
                  aria-current={view === item.id ? "page" : undefined}
                  className={view === item.id ? "is-active" : ""}
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  type="button"
                >
                  <AtlasIcon name={item.icon} size={17} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <section className="admin-content">
          <AdminContentBoundary resetKey={view}>
            {view === "overview" && <AdminDashboard onNavigate={navigate} />}
            {view === "requests" && <AdminAltfragenRequests />}
            {view === "assessments" && <AdminEditor contentType="assessment" />}
            {view === "altfragen" && <AdminEditor contentType="altfragen" />}
            {view === "reports" && <AdminReports />}
            {view === "quality" && <AdminQuestionQualityReport onNavigate={navigate} />}
            {view === "recommendations" && <AdminBlockRecommendations />}
            {view === "reviews" && <AdminAssessmentReviews />}
            {view === "downloads" && <AdminDownloadsManager />}
            {view === "users" && <AdminProgressDashboard />}
            {view === "settings" && <AdminSystemSettings />}
          </AdminContentBoundary>
        </section>
      </div>
    </main>
  );
}

function AdminLoading() {
  return (
    <div className="admin-loading card" aria-label="Admin-Bereich wird geladen">
      <span />
      <span />
      <span />
    </div>
  );
}
