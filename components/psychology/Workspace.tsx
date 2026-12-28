"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminReports } from "../QuestionReports";
import { AtlasBrand } from "../AtlasBrand";
import { BrandContext } from "../BrandContext";
import { AtlasDialog } from "../ui/AtlasDialog";
import { AppTopbar } from "../AppChrome";
import { MainNav } from "../MainNav";
import { MobileNav } from "../MobileNav";
import { DashboardHeading } from "../DashboardHeader";
import { ReadinessRing } from "../ReadinessRing";
import { CloudProgressSync } from "../CloudProgressSync";
import { AssessmentCard } from "../AssessmentCard";
import { Detail } from "../AssessmentDetailClient";
import { TrainingChoices } from "../TrainingChoices";
import { QuizEngine } from "../QuizEngine";
import { Pending } from "../ui/Pending";
import { AtlasIcon } from "../AtlasIcon";
import { ensureSession, getStoredSession } from "@/lib/supabaseClient";
import { signOut } from "@/lib/cloudProgress";
import { getProgressSnapshot, PROGRESS_CHANGED_EVENT } from "@/lib/progressStore";
import { waitForInitialProgress } from "@/lib/progressSync";
import { catalogInsights } from "@/lib/examInsights";
import { APP_VERSION } from "@/lib/appVersion";
import type { Assessment, AssessmentSummary, QuickTrainingType } from "@/lib/types";
import navigation from "../LearningLink.module.css";
import dashboard from "../Dashboard.module.css";
import styles from "./Workspace.module.css";

const root = "/psychology";
type Catalog = {
  admin: boolean;
  catalog: AssessmentSummary[];
  entries?: { summary: AssessmentSummary; live: boolean; draft: boolean }[];
  version?: string;
};
type Payload = Catalog & { assessment?: Assessment };
async function api(body: Record<string, unknown>): Promise<Payload> {
  const session = await ensureSession();
  if (!session) throw new Error("Bitte melde dich erneut an.");
  const response = await fetch("/api/psychology", {
    method: "POST",
    cache: "no-store",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (getStoredSession()?.user.id !== session.user.id) throw new Error("Konto gewechselt.");
  if (!response.ok) throw new Error(result.error || "Laden fehlgeschlagen.");
  return result;
}

export function Workspace() {
  return (
    <>
      <CloudProgressSync />
      <Area />
    </>
  );
}

function Area() {
  const pathname = usePathname();
  const path = pathname.slice(root.length) || "/";
  const match = /^\/(assessment|quiz)\/(psy_[a-z0-9_-]+)$/.exec(path);
  const id = match?.[2];
  const quiz = match?.[1] === "quiz";
  const [response, setResponse] = useState<{ path: string; data?: Payload; error?: string }>();
  const [collapsed, collapse] = useState(false);
  const [entryRings] = useState(() => new Set<string>());
  const [mobile, setMobile] = useState(false);
  const [menu, showMenu] = useState(false);
  const user = getStoredSession()?.user;
  const name = String(user?.user_metadata?.name || user?.email?.split("@")[0] || "Konto");
  useEffect(() => {
    const query = matchMedia("(max-width: 760px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    document.body.classList.toggle("atlas-sidebar-collapsed", collapsed);
    return () => document.body.classList.remove("atlas-sidebar-collapsed");
  }, [collapsed]);
  useEffect(() => {
    let current = true;
    api(id ? { action: "open", id } : { action: "list" })
      .then(async (data) => {
        if (id) await waitForInitialProgress();
        if (current) setResponse({ path, data });
      })
      .catch((e) => {
        if (current) setResponse({ path, error: e.message });
      });
    return () => {
      current = false;
    };
  }, [path, id]);
  if (response?.path !== path)
    return (
      <main className="shell">
        <Pending label="Übungen laden" shape="panel" />
      </main>
    );
  const data = response.data;
  if (
    !data ||
    (path === "/admin" && !data.admin) ||
    (!id && !["/", "/assessments", "/train", "/progress", "/admin"].includes(path))
  ) {
    const error = response.error || "Seite nicht gefunden.";
    return (
      <main className="shell page-state-shell">
        <div className="card page-state-card">
          <h1>{error}</h1>
          {error === "Seite nicht gefunden." ? (
            <Link className="learn-link" prefetch={false} href="/">
              Zur Startseite
            </Link>
          ) : (
            <button className="btn-secondary" onClick={() => window.location.reload()}>
              Erneut versuchen
            </button>
          )}
        </div>
      </main>
    );
  }
  const nav = { pathname: path, isAltfragenContext: false, psychology: true, admin: data.admin };
  return (
    <BrandContext.Provider value={{ variant: "standard", plan: { mode: "included" }, entryRings }}>
      {!quiz && (
        <>
          <MainNav {...nav} />
          <AppTopbar {...nav} collapsed={collapsed} onToggleSidebar={() => collapse(!collapsed)} />
          <MobileNav {...nav} />
        </>
      )}
      <div className={"atlas-account-chrome " + navigation.bar} role="region" aria-label="ATLAS und Konto">
        <AtlasBrand variant="standard" psychology />
        <div className="account-menu">
          <button
            className="account-avatar"
            aria-label="Account-Menü"
            aria-expanded={menu}
            onClick={() => showMenu(true)}
          >
            <span className="account-avatar-mark">
              {name
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join("")
                .toUpperCase()}
            </span>
            <span className="account-avatar-copy">
              <strong>{name}</strong>
              <small>{data.admin ? "Admin" : "Psychologie"}</small>
            </span>
            <AtlasIcon className="account-avatar-chevron" name="chevronRight" />
          </button>
        </div>
      </div>
      {menu && (
        <AtlasDialog label="Account-Menü" className="account-popover" onDismiss={() => showMenu(false)}>
          <div className={styles.stack}>
            <div>
              <h2>{name}</h2>
              <p>{user?.email}</p>
            </div>
            {data.admin && (
              <Link href="/" prefetch={false} className="btn-secondary">
                ATLAS Medizin öffnen
              </Link>
            )}
            <button className="btn-secondary" onClick={() => void signOut()}>
              Abmelden
            </button>
            <button className="learn-link" onClick={() => showMenu(false)}>
              Schliessen
            </button>
          </div>
        </AtlasDialog>
      )}
      {data.assessment ? (
        quiz ? (
          <Round assessment={data.assessment} />
        ) : (
          <Detail key={id} assessment={data.assessment} />
        )
      ) : path === "/admin" ? (
        <Admin initial={data} />
      ) : (
        <Library key={path} path={path} data={data} mobile={mobile} name={name.split(/\s+/)[0]} />
      )}
      {!quiz && (
        <footer className="atlas-footer">
          <span>ATLAS {APP_VERSION}</span>
          <a href="/datenschutz">Datenschutz</a>
          <a href="/nutzungsbedingungen">Nutzungsbedingungen</a>
          <span>© Tim Weibel</span>
        </footer>
      )}
    </BrandContext.Provider>
  );
}

function Round({ assessment }: { assessment: Assessment }) {
  const query = useSearchParams();
  const m = query.get("mode");
  const quick = query.get("quick") || "";
  return (
    <QuizEngine
      key={assessment.id + query.toString()}
      assessment={assessment}
      initialMode={m === "exam" || m === "review" ? m : "training"}
      quick={
        ["wrong", "marked", "random", "adaptive", "unseen", "weak"].includes(quick)
          ? (quick as QuickTrainingType)
          : ""
      }
      resume={query.get("resume") === "1"}
      limit={Math.max(0, Math.min(80, Number(query.get("limit")) || 0))}
    />
  );
}

function Library({
  path,
  data,
  name,
  mobile,
}: {
  path: string;
  data: Catalog;
  name: string;
  mobile: boolean;
}) {
  const [progress, setProgress] = useState(getProgressSnapshot);
  const [search, setSearch] = useState("");
  const [selected, select] = useState("");
  const [depth, setDepth] = useState(10);
  const [exam, setExam] = useState(false);
  useEffect(() => {
    const update = () => setProgress(getProgressSnapshot());
    window.addEventListener(PROGRESS_CHANGED_EVENT, update);
    update();
    return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, update);
  }, []);
  const { catalog } = data;
  const { index, last, totals, today } = catalogInsights(catalog, progress);
  const open = catalog.find((a) => progress[a.id]?.activeSession);
  const next = open || catalog.find((a) => a.id === today?.id) || catalog[0];
  const current = catalog.find((a) => a.id === selected) || next;
  const home = path === "/";
  const train = path === "/train";
  const showProgress = path === "/progress";
  const filtered = catalog.filter((a) =>
    [a.lectureCode, a.title, ...a.tags].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const summary = (
    <section className={"card " + styles.score}>
      <ReadinessRing score={index} label="Readiness" size="detail" entryKey="psychology" />
      <div>
        <h2>Readiness</h2>
        <p>
          {totals.seen} von {totals.total} Fragen gesehen
        </p>
        <p>
          {last.known ? Math.round((100 * last.correct) / last.known) + " % richtig" : "Noch keine Antworten"}
        </p>
        {home && (
          <Link className="learn-link" href={root + "/progress"}>
            Fortschritt ansehen
          </Link>
        )}
      </div>
    </section>
  );
  return (
    <main className={"shell " + dashboard.page + " " + styles.page} id="top">
      {home ? (
        <DashboardHeading mobile={mobile} name={name} />
      ) : (
        <h1>{train ? "Training" : showProgress ? "Fortschritt" : "Übungen"}</h1>
      )}
      {!next ? (
        <section className={dashboard.current}>
          <p className="eyebrow">Psychologie</p>
          <h2>
            {train
              ? "Noch kein Training verfügbar"
              : showProgress
                ? "Noch keine Lerndaten"
                : "Die ersten Übungen folgen bald."}
          </h2>
          <p>
            {showProgress
              ? "Deine Ergebnisse erscheinen hier, sobald du eine Übung bearbeitet hast."
              : "Sobald die ersten Fragen freigegeben sind, kannst du mit dem Training beginnen."}
          </p>
          {data.admin && (
            <Link className="btn-primary" href={root + "/admin"}>
              Übungen verwalten
            </Link>
          )}
        </section>
      ) : (
        <>
          {home && (
            <div className={dashboard.overview}>
              <section className={dashboard.current}>
                <p className="eyebrow">{open ? "Weiterlernen" : "Nächste Übung"}</p>
                <h2>{next.title}</h2>
                <p>
                  {next.lectureCode} · {next.questionCount} Fragen
                </p>
                <Link
                  className="btn-primary"
                  href={root + (open ? "/quiz/" + open.id + "?resume=1" : "/assessment/" + next.id)}
                >
                  {open ? "Runde fortsetzen" : "Übung öffnen"}
                </Link>
                <Link className="learn-link" href={root + "/train"}>
                  Kurztraining
                </Link>
              </section>
              {summary}
            </div>
          )}
          {showProgress && (
            <>
              {summary}
              <h2>Deine Übungen</h2>
              {catalog.map((a) => {
                const p = progress[a.id];
                const info = catalogInsights([a], progress);
                return (
                  <Link className={"card " + styles.row} href={root + "/assessment/" + a.id} key={a.id}>
                    <ReadinessRing score={info.index} label={a.title} />
                    <div>
                      <h3>{a.title}</h3>
                      <p>
                        {info.totals.seen} von {a.questionCount} gesehen · {p?.attempts.length || 0}{" "}
                        {p?.attempts.length === 1 ? "Runde" : "Runden"}
                      </p>
                      {p?.attempts.length ? (
                        <p>
                          Zuletzt {p.lastScore} % · Bestwert {p.bestScore} %
                        </p>
                      ) : null}
                    </div>
                    <AtlasIcon name="chevronRight" />
                  </Link>
                );
              })}
            </>
          )}
          {train && current && (
            <section className={"card " + styles.stack}>
              <label>
                Übung
                <select className="input" value={current.id} onChange={(e) => select(e.target.value)}>
                  {catalog.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>
              <div className={styles.actions}>
                <label>
                  Fragen
                  <select className="input" value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                    {[5, 10, 20, 40, 60, 80].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Modus
                  <select
                    className="input"
                    value={exam ? "exam" : "training"}
                    onChange={(e) => setExam(e.target.value === "exam")}
                  >
                    <option value="training">Training</option>
                    <option value="exam">Prüfung</option>
                  </select>
                </label>
              </div>
              <TrainingChoices
                key={current.id}
                id={current.id}
                sources={[{ id: current.id, questionIds: current.questionIds }]}
                progress={progress}
                depth={depth}
                mode={exam ? "exam" : "training"}
                title={current.title}
              />
            </section>
          )}
          {!train && !showProgress && (
            <>
              {home && <h2>Übungen</h2>}
              <input
                type="search"
                className="input"
                aria-label="Übungen durchsuchen"
                placeholder="Vorlesung oder Thema suchen"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className={styles.grid}>
                {filtered.map((a) => (
                  <AssessmentCard assessment={a} progress={progress[a.id]} key={a.id} />
                ))}
              </div>
              {!filtered.length && <p>Keine passende Übung gefunden.</p>}
            </>
          )}
        </>
      )}
    </main>
  );
}

function Admin({ initial }: { initial: Catalog }) {
  const [data, setData] = useState(initial);
  const [preview, setPreview] = useState<Assessment>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function run(action: string, id?: string, file?: File) {
    setBusy(true);
    setStatus("");
    try {
      const set = file ? JSON.parse(await file.text()) : undefined;
      const result = await api({ action, id, version: data.version, set });
      if (action === "preview") setPreview(result.assessment);
      else {
        setData(result);
        setPreview(undefined);
        setStatus(
          action === "import"
            ? "Entwurf gespeichert. Prüfe die Fragen vor der Freigabe."
            : action === "publish"
              ? "Übung veröffentlicht."
              : "Übung ausgeblendet.",
        );
      }
    } catch (e) {
      setStatus(
        e instanceof SyntaxError
          ? "Die Datei enthält kein gültiges JSON."
          : e instanceof Error
            ? e.message
            : "Speichern fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={"shell " + styles.page} id="top">
      <h1>Admin</h1>
      <section className={"card " + styles.stack}>
        <h2>Psychologie-Übungen</h2>
        <p>
          {data.catalog.length} veröffentlicht · {data.entries?.filter((e) => e.draft).length || 0} Entwürfe
        </p>
        <label>
          ATLAS-Fragenset als Entwurf importieren
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run("import", undefined, file);
              e.target.value = "";
            }}
          />
        </label>
        <details>
          <summary>Importformat</summary>
          <p>
            ATLAS-JSON mit dem Block «Psychologie». Die Kennungen des Sets und jeder Frage beginnen mit psy_.
            Dieselbe Set-Kennung aktualisiert den Entwurf. Die bisherige Fassung bleibt bis zur Freigabe
            online.
          </p>
        </details>
        <span role="status">{busy ? "Wird geladen …" : status}</span>
      </section>
      <section className={"card " + styles.stack}>
        <h2>Fragenmeldungen</h2>
        <AdminReports
          openPsychology={async (id) => (await api({ action: "open", id })).assessment?.questions || []}
        />
      </section>
      {data.entries?.map(({ summary: a, draft, live }) => (
        <section key={a.id} className={"card " + styles.stack}>
          <h2>{a.title}</h2>
          <p>
            {a.lectureCode} · {a.questionCount} Fragen · {live ? "Veröffentlicht" : "Ausgeblendet"}
            {draft ? " · Entwurf" : ""}
          </p>
          <div className={styles.actions}>
            <button className="btn-secondary" disabled={busy} onClick={() => void run("preview", a.id)}>
              Vorschau
            </button>
            {live && (
              <button className="btn-secondary" disabled={busy} onClick={() => void run("hide", a.id)}>
                Ausblenden
              </button>
            )}
          </div>
          {preview?.id === a.id && (
            <>
              <ol className={styles.stack}>
                {preview.questions.map((q, i) => (
                  <li key={q.id}>
                    <strong>
                      {i + 1}. {q.stem}
                    </strong>
                    {q.options.map((o) => (
                      <p key={o.id}>
                        {o.correct ? "✓" : "×"} {o.text}
                      </p>
                    ))}
                    <p>{q.structuredExplanation?.correctReasoning || q.explanation}</p>
                  </li>
                ))}
              </ol>
              {(draft || !live) && (
                <button className="btn-primary" disabled={busy} onClick={() => void run("publish", a.id)}>
                  Für Psychologie freigeben
                </button>
              )}
            </>
          )}
        </section>
      ))}
    </main>
  );
}
