"use client";

import { useEffect, useRef, useState } from "react";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { endPresence, mountActivity, recordInteraction, updateArea, visibilityChanged } from "@/lib/activity/tracker";

// Mounted only inside the authenticated study shell. Never used by AdminWorkspace,
// the profile preview, the editor or account/sign-in forms.
export function ActivityBridge({ path }: { path: string }) {
  const route = useRef(path);
  const [owner,setOwner] = useState(() => getStoredSession()?.user.id);
  useEffect(() => {
    const change = () => setOwner(getStoredSession()?.user.id);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,change);
    window.addEventListener("storage",change);
    change();
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,change);
      window.removeEventListener("storage",change);
    };
  },[]);
  useEffect(() => { route.current = path; updateArea(path); },[path]);
  useEffect(() => {
    if (!owner) return;
    const dispose = mountActivity(owner, route.current);
    const input = ["pointerdown","keydown","wheel","touchstart"];
    for (const name of input) window.addEventListener(name,recordInteraction,{capture:true,passive:true});
    document.addEventListener("visibilitychange",visibilityChanged);
    window.addEventListener("pagehide",endPresence);
    window.addEventListener("pageshow",visibilityChanged);
    window.addEventListener("online",visibilityChanged);
    return () => {
      for (const name of input) window.removeEventListener(name,recordInteraction,true);
      document.removeEventListener("visibilitychange",visibilityChanged);
      window.removeEventListener("pagehide",endPresence);
      window.removeEventListener("pageshow",visibilityChanged);
      window.removeEventListener("online",visibilityChanged);
      dispose();
    };
  },[owner]);
  return null;
}
