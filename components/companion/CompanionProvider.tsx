"use client";

import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { saveAriPreference } from "@/lib/cloudProgress";
import { getStoredSession } from "@/lib/supabaseClient";
import type { MemberStatus } from "@/lib/memberSession";
import { useUserStudyContext } from "../study/UserStudyProvider";
import { initialVisibility, pendingChoice, readReduction, savedChoice, store } from "./companionStorage";
import type { AriChoice, QuizScene } from "./companion.types";
import { sceneAllowed } from "./feedback";

const View = lazy(() => import("./AriCompanion").catch(() => ({ default: () => <></> })));
const Report = createContext<(scene: QuizScene | null) => void>(() => {});
const Scene = createContext<QuizScene | null>(null);
type Controls = {
  enabled: boolean; reduced: boolean; failed: boolean;
  setEnabled: (enabled: boolean) => void;
  setReduced: (reduced: boolean) => void;
};
const Preferences = createContext<Controls | null>(null);
export const useAriSettings = () => useContext(Preferences);
export const useCompanion = () => useContext(Report);

export function CompanionProvider({ children }: { children: ReactNode }) {
  const [scene, report] = useState<QuizScene | null>(null);
  return <Report.Provider value={report}><Scene.Provider value={scene}>{children}</Scene.Provider></Report.Provider>;
}

type Props = { children: ReactNode; member?: MemberStatus | null; path: string; waiting: boolean };

export function AriSurface({ children, member, path, waiting }: Props) {
  const { profile, hydrated, authenticated, settings, ariChoice } = useUserStudyContext();
  const owner = profile?.id;
  // Never key the learning subtree by membership or visibility.
  const allowed = !!(hydrated && authenticated && owner && owner === getStoredSession()?.user.id && member?.ari?.owner === owner);
  const controls = usePreferences(allowed ? owner : undefined, member?.ari?.defaultOn ?? false,
    settings.ariEnabled, ariChoice);
  return <Preferences.Provider value={waiting ? null : controls}>
    {children}
    {owner && controls?.enabled && !waiting &&
      <AriLayer key={owner} owner={owner} path={path} controls={controls}/>}
  </Preferences.Provider>;
}

function AriLayer({ owner, path, controls }: { owner: string; path: string; controls: Controls }) {
  const scene = useContext(Scene);
  const position = useRef<{ x: number; y: number } | null>(null);
  if (!sceneAllowed(path, owner, scene)) return null;
  return <Suspense fallback={null}><View owner={owner} path={path} position={position}
    scene={scene?.path === path ? scene : null} reduced={controls.reduced}
    hide={() => controls.setEnabled(false)} /></Suspense>;
}

function usePreferences(owner: string | undefined, defaultOn: boolean, legacy: boolean, remote?: AriChoice) {
  const [state, setState] = useState<{
    owner: string; local?: AriChoice; fallback?: AriChoice; reduced: boolean; failed: boolean;
  }>();
  const serial = useRef({ revision: 0 });
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    if (!owner) { setState(undefined); return; }
    const local = pendingChoice(owner);
    setState({ owner, local, fallback: savedChoice(owner), reduced: readReduction(owner), failed: !!local });
    const channel = serial.current;
    return () => { channel.revision++; };
  }, [owner]);
  return useMemo<Controls | null>(() => {
    if (!owner || state?.owner !== owner) return null;
    const active = () => getStoredSession()?.user.id === owner;
    return {
      enabled: initialVisibility(defaultOn, legacy, remote ?? state.fallback, state.local),
      reduced: state.reduced, failed: state.failed,
      setReduced(reduced) {
        if (!active()) return;
        store(owner, "reduce", reduced);
        setState(prev => prev?.owner === owner ? { ...prev, reduced } : prev);
      },
      setEnabled(ariEnabled) {
        if (!active()) return;
        const local: AriChoice = { version: 1, ariEnabled };
        const version = ++serial.current.revision;
        store(owner, "pending", local);
        setState(prev => prev?.owner === owner ? { ...prev, local, failed: false } : prev);
        // Serialize quick toggles. An older response cannot acknowledge a newer choice.
        writes.current = writes.current.then(async () => {
          if (version !== serial.current.revision || !active()) return;
          try {
            await saveAriPreference(owner, ariEnabled);
            if (version === serial.current.revision && active() && pendingChoice(owner)?.ariEnabled === ariEnabled) {
              store(owner, "choice", local);
              store(owner, "pending", null);
            }
          } catch {
            if (version === serial.current.revision && active())
              setState(prev => prev?.owner === owner ? { ...prev, failed: true } : prev);
          }
        });
      }
    };
  }, [owner, state, defaultOn, legacy, remote]);
}
