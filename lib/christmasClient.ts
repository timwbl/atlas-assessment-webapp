"use client";

import { ensureSession, getStoredSession, getSupabaseConfig } from "./supabaseClient";
import type { DealStatus } from "./christmasOffer";

export async function dealRequest<T = DealStatus>(account: string, data?: object): Promise<T> {
  const session = await ensureSession();
  if (session?.user.id !== account) throw new Error("Bitte melde dich erneut an.");
  const response = await fetch("/api/billing/christmas", {
    method:data ? "POST":"GET", cache:"no-store", keepalive:!!data,
    headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},
    body:data ? JSON.stringify(data) : undefined
  });
  const result = await response.json();
  if (!response.ok || getStoredSession()?.user.id !== account) {
    throw new Error(result.error || "Das Angebot konnte nicht geprüft werden.");
  }
  return result;
}

export const channelName = (id:string) => "atlas:fs27:change:"+id;
export function notifyPurchase(id:string) {
  try {
    const channel = new BroadcastChannel(channelName(id));
    channel.postMessage("refresh");
    channel.close();
  } catch { /* storage fallback */ }
  try { localStorage.setItem(channelName(id),String(Date.now())); } catch { /* focus / polling fallback */ }
}

// Only an account-scoped invalidation signal travels over Realtime.
// Never trust it to grant access. Polling remains available after disconnects.
export function watchPurchase(account:string, live:boolean, changed:()=>void) {
  let closed=false;
  let stop:(()=>void)|undefined;
  const config=getSupabaseConfig();
  if (!config) return;
  void import("@supabase/supabase-js").then(async ({createClient})=>{
    const client=createClient(config.url,config.anonKey,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      accessToken:async()=>{
        const session=getStoredSession();
        return session?.user.id===account ? session.access_token : null;
      }
    });
    await client.realtime.setAuth();
    if (closed) return;
    const channel=client.channel("fs27-"+account)
      .on("postgres_changes",{event:"*",schema:"public",table:"atlas_xmas27_changes",filter:"live=eq."+live},
        ()=>{if (!closed) changed();}).subscribe();
    stop=()=>{void client.removeChannel(channel);};
  }).catch(()=>{});
  return ()=>{closed=true;stop?.();};
}
