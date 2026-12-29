"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { plusRequest, quotasChanged } from "@/lib/plusClient";
import { getProgress } from "@/lib/progressStore";
import { waitForInitialProgress } from "@/lib/progressSync";
import { getStoredSession } from "@/lib/supabaseClient";
import type { Assessment } from "@/lib/types";
import { AtlasPageLoading } from "./AtlasPageLoading";
import { QuizEngine } from "./QuizEngine";

type Issue = { message: string; retry: boolean };

export function DailyQuiz({ id }: { id: string }) {
  const [data, setData] = useState<Assessment>();
  const [error, setError] = useState<Issue>();
  const [warning, setWarning] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const owner = getStoredSession()?.user.id;
    const current = () => active && owner && getStoredSession()?.user.id === owner;
    async function open() {
      await waitForInitialProgress();
      if (!current()) return;
      const progress = getProgress(id);
      if (progress.attempts.length) {
        setError({message: "Diese Runde ist abgeschlossen.", retry: false});
        void plusRequest({kind: "finish", target: id}).catch(() => undefined);
        return;
      }
      if (progress.activeSessionClearedAt && !progress.activeSession) {
        setError({message: "Du hast diese Runde ohne Wertung geschlossen.", retry: false});
        return;
      }
      const {assessment} = await plusRequest({kind: "open", target: id});
      if (!current()) return;
      if (!assessment || assessment.id !== id || !Array.isArray(assessment.questions) || !assessment.questions.length) {
        setError({message: "Für diese Tagesrunde sind keine Fragen verfügbar.", retry: true});
        return;
      }
      setData(assessment);
    }
    void open().catch(reason => {
      if (!current()) return;
      const message = reason instanceof Error && reason.name === "Error" ? reason.message :
        "Die Tagesrunde konnte nicht geladen werden. Prüfe deine Verbindung.";
      setError({message, retry: !/abgeschlossen|nicht mehr verfügbar/.test(message)});
    });
    return () => { active = false; };
  }, [id, retry]);

  function finish() {
    void plusRequest({kind: "finish", target: id}).then(() => {
      setWarning(false);
      window.dispatchEvent(new Event(quotasChanged));
    }).catch(() => setWarning(true));
  }
  if (error) return (
    <main id="top" className="shell page-state-shell">
      <section className="card page-state-card">
        <h1>Tagesrunde</h1>
        <p role="alert">{error.message}</p>
        {error.retry && <button type="button" className="btn-secondary" onClick={() => {
          setError(undefined);
          setRetry(n => n + 1);
        }}>Erneut versuchen</button>}
        <Link prefetch={false} className="learn-link" href="/train">Zum Training</Link>
      </section>
    </main>
  );
  if (!data) return <AtlasPageLoading/>;
  return <>
    {warning && <button className="btn-secondary" onClick={finish}>Rundenstatus erneut speichern</button>}
    <QuizEngine assessment={data} initialMode="training" resume onDailyFinish={finish}/>
  </>;
}
