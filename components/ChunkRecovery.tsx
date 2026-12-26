"use client";

import { useEffect, useState } from "react";
import {
  clearChunkRecoveryGuard,
  isChunkLoadError,
  recoverFromChunkLoadError
} from "@/lib/clientChunkRecovery";

export function ChunkRecovery() {
  const [update,setUpdate]=useState(false);
  useEffect(() => {
    const advise=()=>setUpdate(true);
    window.addEventListener("atlas-quiz-update",advise);
    const clearTimer = window.setTimeout(clearChunkRecoveryGuard, 15_000);
    const onError = (event: ErrorEvent) => {
      if (isChunkLoadError(event.error || event.message)) {
        event.preventDefault();
        void recoverFromChunkLoadError(event.error || event.message);
      }
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason)) {
        event.preventDefault();
        void recoverFromChunkLoadError(event.reason);
      }
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("atlas-quiz-update",advise);
      window.clearTimeout(clearTimer);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return update ? <div className="shell" role="status">
    Ein Teil der Seite konnte nicht geladen werden. Sichere deine Runde vor dem Neuladen.{" "}
    <button className="learn-link" type="button" onClick={()=>setUpdate(false)}>Schliessen</button>
  </div> : null;
}
