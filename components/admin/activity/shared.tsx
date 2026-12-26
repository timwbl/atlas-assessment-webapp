"use client";

import { Pending } from "@/components/ui/Pending";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { AdminAccessError, readActivity } from "@/lib/adminInsights";
import type { Parameters, Report, Status, Views } from "@/lib/activity/reports";
import { count, stamp, statuses } from "./format";
import s from "./Activity.module.css";

export function useReport<K extends keyof Views>(view:K, params:Parameters, interval=0, paused=false) {
  const key = JSON.stringify([view,params]);
  const [value,set] = useState<{ key:string; data?:Views[K]; error?:string; pending:boolean }>({key,pending:true});
  const [revision,retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let running = false, timer = 0;
    const [name,options] = JSON.parse(key) as [K,Parameters];
    const load = () => {
      window.clearTimeout(timer);
      if (running || controller.signal.aborted || document.hidden || paused) return;
      running = true;
      set(old => old.key===key ? {...old,pending:true,error:undefined} : {key,pending:true});
      readActivity(name,options,controller.signal).then(data => {
        if (!controller.signal.aborted) set({key,data,pending:false});
      }).catch((err:unknown) => {
        if (!controller.signal.aborted) set(old => ({
          key,pending:false,data:old.key===key && interval && !(err instanceof AdminAccessError) ? old.data : undefined,
          error:err instanceof Error ? err.message : "Daten konnten nicht geladen werden."
        }));
      }).finally(() => {
        running = false;
        if (interval && !controller.signal.aborted && !document.hidden) timer=window.setTimeout(load,interval);
      });
    };
    const resume = () => { if (document.hidden) window.clearTimeout(timer); else load(); };
    load();
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("online",resume);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("online",resume);
    };
  },[key,interval,revision,paused]);
  return { ...(value.key===key ? value : {pending:true,data:undefined,error:undefined}), refresh:()=>retry(n=>n+1) };
}

export function ReadState({ state, children, title="Auswertung" }: {
  state:{data?:Report;error?:string;refresh:()=>void}; children:ReactNode; title?:string;
}) {
  if (!state.data && !state.error) return <Pending shape="list" label={title+" laden"}/>;
  if (state.data && !state.data.coverage) return <div className={s.empty} role="status">
    <strong>Die Aktivitätsmessung ist ausgeschaltet.</strong><p>Es liegen keine Messwerte vor. Die Nutzerverwaltung bleibt verfügbar.</p>
  </div>;
  if (state.data?.excluded) return <p role="status" className={s.empty}>Dieses Konto ist in der aktuellen Filterauswahl ausgeblendet.</p>;
  return <>
    {state.error && <div className={s.notice} role="alert">
      <span>{state.error} {state.data ? "Der letzte Stand bleibt sichtbar." : ""}</span>
      <button className={s.control} type="button" onClick={state.refresh}><RotateCw size={15}/>Erneut laden</button>
    </div>}
    {state.data && children}
  </>;
}

export function StatusText({status}:{status:Status}) {
  return <span data-status={status} className={s.status}><i/>{statuses[status]}</span>;
}
export function Avatar({name}:{name:string}) {
  const parts = name.split(/\s+/);
  return <span className={s.avatar} aria-hidden>{(parts[0][0] + (parts.length>1 ? parts.at(-1)?.[0] || "" : parts[0][1] || "")).toUpperCase()}</span>;
}
export function Pages({page,total,setPage,more}:{
  page:number; total?:number; setPage:(page:number)=>void; more?:boolean
}) {
  const next = more ?? (page+1)*25 < (total || 0);
  if (!page && !next) return null;
  return <div className={s.pages}>
    <button type="button" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/>Zurück</button>
    <span>Seite {page+1}{total!=null ? " von "+count(Math.ceil(total/25)) : ""}</span>
    <button type="button" disabled={!next} onClick={()=>setPage(page+1)}>Weiter<ChevronRight size={16}/></button>
  </div>;
}
export function Coverage({report}:{report:Report}) {
  const partial=report.coverage && Date.parse(report.from)<Date.parse(report.coverage);
  return <div className={s.coverage}>
    {partial && <p>Unvollständige Messung. Aktivität ist erst ab {stamp(report.coverage)} verfügbar.</p>}
    <details>
      <summary>Messung und Datenstand</summary>
      <p>Alle Zeiten gelten für Zürich. Stand {stamp(report.now)}. Die Messung läuft seit {stamp(report.since)}. Persönliche Aktivität bleibt bis zu 30 Tage verfügbar. Ein Strich bedeutet, dass ein Wert fehlt. Eine Null steht für eine gemessene Zeit ohne Treffer.</p>
      <p>Ein sichtbares Fenster und eine Interaktion oder ein Lernereignis zählen als Aktivität. Ohne Eingabe endet die Schätzung nach {report.idle/60} Minuten, ohne Lebenszeichen spätestens nach {report.grace} Sekunden. Mehrere Geräte derselben Person zählen zusammen einmal. Nach {report.gap/60} Minuten Pause beginnt eine neue Sitzung.</p>
      <p>Abschlüsse zählen zum Zeitpunkt der Abgabe. Die Quote berücksichtigt nur im Zeitraum gestartete Runden, einschliesslich späterer Abgaben. Registrierungen stammen aus den noch bestehenden Konten. Bei Lernfiltern zählen die Konten mit passender Nutzung im Zeitraum. Anmeldungen sind separat erfasst.</p>
      <p>Neu sind im Zeitraum registrierte und aktive Konten. Wiederkehrend bedeutet, dass eine Person an mindestens zwei verschiedenen Zürcher Kalendertagen aktiv war, davon mindestens einmal im Zeitraum. Frühere Tage zählen ab Messbeginn, höchstens 30 Tage zurück. Neu registrierte Personen können bereits wiederkehren.</p>
      <p>Personenbezogene Aufrufe werden protokolliert. Ausgeblendete oder ältere App-Versionen, Verbindungsprobleme und blockierter Speicher können die Messung einschränken.</p>
    </details>
  </div>;
}
