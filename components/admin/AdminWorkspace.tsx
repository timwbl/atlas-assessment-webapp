"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AtlasIcon, type AtlasIconName } from "@/components/AtlasIcon";
import { AtlasBrand } from "@/components/AtlasBrand";
import { canLeave, clearSession, go, memory, remember } from "./editorial/client";
import { family } from "@/lib/editorial/model";
import Search from "./editorial/Search";
import { AdminDashboard, ChristmasStats } from "./AdminDashboard";
import { AdminContentBoundary } from "./AdminContentBoundary";
import styles from "./AdminConsole.module.css";

export type AdminView =
  | "overview"
  | "rules"
  | "import"
  | "campaigns"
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

const AdminEditor = dynamic(() => import("@/components/AdminEditor").then((module) => module.AdminEditor), {
  loading: AdminLoading,
});
const AdminAltfragenRequests = dynamic(
  () => import("@/components/AdminAltfragenRequests").then((module) => module.AdminAltfragenRequests),
  { loading: AdminLoading },
);
const Campaigns = dynamic(() => import("./editorial/Operations").then((m) => m.Campaigns), {
  loading: AdminLoading,
});
const Rules = dynamic(() => import("./editorial/Rules"), { loading: AdminLoading });
const AdminAssessmentReviews = dynamic(
  () => import("@/components/AdminAssessmentReviews").then((module) => module.AdminAssessmentReviews),
  { loading: AdminLoading },
);
const AdminQuestionQualityReport = dynamic(
  () => import("./AdminQuestionQualityReport").then((module) => module.AdminQuestionQualityReport),
  { loading: AdminLoading },
);
const AdminBlockRecommendations = dynamic(
  () => import("@/components/AdminBlockRecommendations").then((module) => module.AdminBlockRecommendations),
  { loading: AdminLoading },
);
const AdminDownloadsManager = dynamic(
  () => import("@/components/AdminDownloadsManager").then((module) => module.AdminDownloadsManager),
  { loading: AdminLoading },
);
const AdminProgressDashboard = dynamic(
  () => import("@/components/AdminProgressDashboard").then((module) => module.AdminProgressDashboard),
  { loading: AdminLoading },
);
const AdminSystemSettings = dynamic(
  () => import("./AdminSystemSettings").then((module) => module.AdminSystemSettings),
  { loading: AdminLoading },
);

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: AdminView; label: string; icon: AtlasIconName }>;
}> = [
  {
    label: "Verwaltung",
    items: [
      { id: "overview", label: "Übersicht", icon: "dashboard" },
      { id: "users", label: "Nutzer:innen", icon: "people" },
      { id: "requests", label: "Altfragen-Anfragen", icon: "shield" },
      { id: "reviews", label: "Kommentare", icon: "psychosocial" },
    ],
  },
  {
    label: "Lerninhalte",
    items: [
      { id: "quality", label: "Fragenqualität", icon: "checklist" },
      { id: "assessments", label: "Übungen", icon: "book" },
      { id: "altfragen", label: "Altfragen", icon: "archive" },
      { id: "reports", label: "Fragenmeldungen", icon: "clipboard" },
      { id: "rules", label: "Frageneinstellungen", icon: "settings" },
      { id: "import", label: "Sets und Import", icon: "book" },
      { id: "recommendations", label: "Empfehlungen", icon: "star" },
      { id: "downloads", label: "Downloads", icon: "folder" },
    ],
  },
  {
    label: "Betrieb",
    items: [
      { id: "campaigns", label: "ATLAS+ und Aktionen", icon: "star" },
      { id: "settings", label: "System", icon: "settings" },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap(({ items }) => items);

export function AdminWorkspace() {
  const [view, setView] = useState<AdminView>(() => {
    const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    return NAV_ITEMS.find((item) => item.id === hash)?.id || "overview";
  });
  const [area, setArea] = useState<"assessment" | "altfragen">("assessment");
  const [revision, resetView] = useState(0);
  useEffect(() => {
    const reset = () => resetView((v) => v + 1);
    window.addEventListener("atlas:desk-open", reset);
    return () => window.removeEventListener("atlas:desk-open", reset);
  }, []);
  const [locking, setLocking] = useState(false);

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.slice(1) || "overview";
      if (!canLeave()) {
        window.history.forward();
        return;
      }
      remember(
        "recent",
        [hash.split("/")[0], ...memory<string[]>("recent", []).filter((x) => x !== hash.split("/")[0])].slice(
          0,
          6,
        ),
      );
      if (hash.startsWith("quality/")) {
        history.replaceState(history.state, "", "#quality");
        try {
          const [, id, q] = hash.split("/").map(decodeURIComponent);
          if (!id || !q) throw Error();
          remember("state:quality", {
            filters: { view: "all", id },
            target: JSON.stringify([family(id), id, q]),
            page: 0,
            tab: "Prüfen",
          });
          setView("quality");
          window.dispatchEvent(new Event("atlas:desk-open"));
        } catch {
          setView("quality");
          remember("state:quality", { filters: { view: "all" }, target: "unknown", page: 0, tab: "Prüfen" });
          window.dispatchEvent(new Event("atlas:desk-open"));
        }
        return;
      }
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
    go(next);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  async function lockAdmin() {
    if (!canLeave()) return;
    clearSession();
    setLocking(true);
    await fetch("/api/admin/access", { method: "DELETE" }).catch(() => undefined);
    window.location.assign("/");
  }

  return (
    <main className={`admin-shell ${styles.workspace} ${styles.userWorkspace}`}>
      <header className={`admin-topbar ${styles.topbar}`}>
        <div>
          <AtlasBrand inline />
          <h1>
            {active.label}
            {
              <span role="navigation" aria-label="Admin-Navigation" className={styles.adminSelect}>
                <AtlasIcon name="chevronDown" size={20} />
                <select
                  aria-label="Admin-Bereich"
                  value={view}
                  onChange={(event) => navigate(event.target.value as AdminView)}
                >
                  {NAV_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </span>
            }
          </h1>
        </div>
        <div className="admin-topbar-actions">
          <Search items={NAV_ITEMS} />
          <Link
            onClick={(e) => {
              if (!canLeave()) e.preventDefault();
            }}
            className="btn-secondary"
            href="/"
          >
            Zur App
          </Link>
          <button aria-busy={locking} className="btn-secondary" disabled={locking} onClick={() => void lockAdmin()} type="button">
            <ActionLabel busy={locking}>Admin sperren</ActionLabel>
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
            {["quality", "altfragen", "assessments", "reports"].includes(view) && (
              <AdminQuestionQualityReport key={view} view={view} />
            )}
            {view === "rules" && <Rules key={revision} />}
            {view === "campaigns" && (
              <>
                <Campaigns />
                <ChristmasStats archive revision={0} refresh={() => window.location.reload()} />
              </>
            )}
            {view === "import" && (
              <>
                <div className="flex gap-2 mb-4">
                  <button className="btn-secondary" onClick={() => setArea("assessment")}>
                    Übungen
                  </button>
                  <button className="btn-secondary" onClick={() => setArea("altfragen")}>
                    Altfragen
                  </button>
                </div>
                <AdminEditor contentType={area} key={area} />
              </>
            )}
            {view === "recommendations" && <AdminBlockRecommendations />}
            {view === "reviews" && <AdminAssessmentReviews />}
            {view === "downloads" && <AdminDownloadsManager key={revision} />}
            {view === "users" && <AdminProgressDashboard key={revision} />}
            {view === "settings" && <AdminSystemSettings />}
          </AdminContentBoundary>
        </section>
      </div>
    </main>
  );
}

function AdminLoading() {
  return <Pending shape="list" label="Adminbereich öffnen"/>;
}
