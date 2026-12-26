"use client";

import Link from "./LearningLink";
import { useEffect, useState, type ReactNode } from "react";
import { isAltfragenBlock } from "@/lib/altfragenBlock";
import type { StudyMenu } from "@/lib/studyMenu";
import { ALTFRAGEN_ACCESS_CHANGED_EVENT, canAccessAltfragen } from "@/lib/altfragenAccess";
import { isProtectedAltfragenCatalog } from "@/lib/altfragenCatalog";
import { isEkpSelfTest } from "@/lib/ekpAltfragen";
import {
  isStale,
  loadSavedEdition,
  loadStudyAssessment,
  loadStudyMenu,
  StudyLoadError,
} from "@/lib/assessmentClient";
import { currentPlan, PLAN_CHANGED_EVENT } from "@/lib/plusClient";
import { findSavedRound, waitForInitialProgress } from "@/lib/progressSync";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import type { Assessment } from "@/lib/types";
import { AltfragenAccessPanel } from "./AltfragenAccessPanel";
import { AtlasPageLoading } from "./AtlasPageLoading";

type Props =
  | {
      id: string;
      round: "start" | "resume" | "single";
      children: (assessment: Assessment) => ReactNode;
    }
  | {
      id: string;
      round?: undefined;
      children: (assessment: Assessment | StudyMenu) => ReactNode;
    };
type Failure = "absent" | "empty" | "changed" | "auth" | "approval" | "denied" | "failed" | "noRound";
type State = { owner: string; id: string; assessment: Assessment | StudyMenu } | { id: string; failure: Failure };

const messages: Record<Failure, [string, string]> = {
  absent: ["Übung nicht gefunden", "Diese Übung ist nicht mehr verfügbar. Wähle eine andere Vorlesung."],
  empty: ["Keine Fragen verfügbar", "Für diese Auswahl gibt es noch keine Fragen."],
  changed: [
    "Der Inhalt hat sich geändert",
    "Die Auswahl passt nicht mehr zum aktuellen Fragensatz. Dein bisheriger Stand bleibt erhalten.",
  ],
  auth: ["Bitte erneut anmelden", "Deine Anmeldung ist abgelaufen. Melde dich erneut an, um weiterzulernen."],
  approval: ["Freigabe erforderlich", "Für diese Altfragen brauchst du eine Freigabe."],
  denied: ["Kein Zugriff", "Dein aktueller Zugang umfasst diese Übung nicht."],
  failed: [
    "Übung konnte nicht geladen werden",
    "Prüfe die Verbindung und versuche es erneut. Dein gespeicherter Stand bleibt erhalten.",
  ],
  noRound: [
    "Keine offene Runde gefunden",
    "Falls du auf einem anderen Gerät gelernt hast, prüfe dort den Speicherstand und lade die Runde erneut.",
  ],
};

function account() {
  return getStoredSession()?.user.id || "";
}

export function StudyAssessment({ id, round, children }: Props) {
  const [state, setState] = useState<State>();
  const [version, setVersion] = useState(0);
  const retry = () => {
    setState(undefined);
    setVersion((v) => v + 1);
  };
  useEffect(() => {
    const owner = account();
    const self = isEkpSelfTest(id);
    const restricted = isProtectedAltfragenCatalog(id) && !self;
    let active = true;
    let requiresApproval = restricted;
    const valid = () => active && account() === owner;
    const fail = (failure: Failure) => {
      if (valid()) setState({ id, failure });
    };
    const reset = () => {
      active = false;
      retry();
    };
    const auth = () => {
      if (owner !== account()) reset();
    };
    const rights = () => {
      if (requiresApproval) reset();
    };
    async function load() {
      const plan = currentPlan();
      if (restricted && plan.mode === "plus" && !plan.approved) return fail("approval");
      const [assessment, saved] = await Promise.all([
        round ? loadStudyAssessment(id) : loadStudyMenu(id),
        round === "resume" ? findSavedRound(id) : round === "start" ? waitForInitialProgress() : true,
      ]);
      if (!valid()) return;
      if (!assessment || assessment.active === false) return fail("absent");
      requiresApproval = restricted || (!self && isAltfragenBlock(assessment.block));
      // Protected IDs always come from a fresh, authenticated, no-store
      // response. Unexpected legacy blocks still need an explicit check.
      if (!restricted && requiresApproval && !(await canAccessAltfragen({ strict: true }))) return fail("approval");
      if (!("questions" in assessment ? assessment.questions.length : assessment.questionIds.length))
        return fail("empty");
      if (round === "resume" && !saved) return fail("noRound");
      if (!valid()) return;
      const selected =
        saved && typeof saved === "object" && "questions" in assessment
          ? await loadSavedEdition(assessment, saved)
          : assessment;
      if (valid()) setState({ id, owner, assessment: selected });
    }
    void load().catch((e) => {
      const status = e instanceof StudyLoadError ? e.status : 0;
      fail(
        status === 401
          ? "auth"
          : status === 403 && requiresApproval
            ? "approval"
            : status === 403 || status === 402
              ? "denied"
              : status === 404
                ? "absent"
                : status === 409
                  ? "changed"
                  : status === 422
                    ? "empty"
                    : "failed",
      );
    });
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, auth);
    window.addEventListener("storage", auth);
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, rights);
    window.addEventListener(PLAN_CHANGED_EVENT, reset);
    return () => {
      active = false;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, auth);
      window.removeEventListener("storage", auth);
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT, rights);
      window.removeEventListener(PLAN_CHANGED_EVENT, reset);
    };
  }, [id, round, version]);

  if (!state || state.id !== id || ("owner" in state && state.owner !== account()))
    return <AtlasPageLoading title={round ? "Runde vorbereiten" : "Übung öffnen"}/>;

  if ("failure" in state) {
    const { failure } = state;
    const [title, message] = messages[failure];
    if (failure === "approval")
      return (
        <main id="top" className="shell atlas-subpage-shell">
          <AltfragenAccessPanel approvalOnly={currentPlan().mode === "plus"} onUnlocked={retry} />
          <Link prefetch={false} href="/assessments" className="learn-link">
            Zu den Übungen
          </Link>
        </main>
      );
    return (
      <main id="top" className="shell page-state-shell">
        <section role="alert" className="card page-state-card">
          <h1>{title}</h1>
          <p>{message}</p>
          <div className="flex gap-3 flex-wrap mt-4">
            {["failed", "changed", "noRound", "empty"].includes(failure) && (
              <button type="button" className="btn-primary" onClick={retry}>
                Erneut versuchen
              </button>
            )}
            {failure === "noRound" && (
              <Link prefetch={false} href={"/assessment/" + encodeURIComponent(id)} className="btn-secondary">
                Neue Runde wählen
              </Link>
            )}
            {failure === "auth" && (
              <Link prefetch={false} href="/" className="btn-primary">
                Zur Anmeldung
              </Link>
            )}
            {failure === "denied" && (
              <Link prefetch={false} href="/abo" className="btn-secondary">
                Zugang prüfen
              </Link>
            )}
            <Link prefetch={false} className="learn-link" href="/assessments">
              Zu den Übungen
            </Link>
          </div>
        </section>
      </main>
    );
  }
  return (
    <>
      {isStale(state.assessment) && (
        <p className="shell" role="status">
          Gespeicherte Ausgabe. Der Inhalt ist möglicherweise veraltet.
          {!round && (
            <>
              {" "}
              <button type="button" className="learn-link" onClick={retry}>
                Erneut laden
              </button>
            </>
          )}
        </p>
      )}
      {round ? "questions" in state.assessment && children(state.assessment) : children(state.assessment)}
    </>
  );
}
