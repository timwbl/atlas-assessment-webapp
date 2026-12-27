import { registeredBlock } from "@/lib/blockRegistry";
import type { Context, Metric, Period, Status } from "@/lib/activity/reports";

const zone = "Europe/Zurich";
const formatter = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-CH",{timeZone:zone,...options});
const dayOfMonth = formatter({day:"numeric",month:"short"});
const shortDay = formatter({weekday:"short", day:"numeric",month:"short"});
const fullDay = formatter({weekday:"long", day:"numeric", month:"long", year:"numeric"});
const hhmm = formatter({hour:"2-digit",minute:"2-digit"});
const hhmmss = formatter({hour:"2-digit",minute:"2-digit",second:"2-digit"});
const iso = new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
const integer = new Intl.NumberFormat("de-CH");
const decimal = new Intl.NumberFormat("de-CH",{maximumFractionDigits:3});
export const count = (n?: number|null) => n == null ? "–" : integer.format(n);
export const precise = (n: number) => decimal.format(n);
export const pad = (n: number) => String(n).padStart(2,"0");
export const keyDay = (x: string|number) => iso.format(new Date(x));
export const date = (x: string) => dayOfMonth.format(new Date(x));
export const weekday = (x: string) => shortDay.format(new Date(x));
export const fullDate = (x: string) => fullDay.format(new Date(x));
// The two occurrences of 02:xx on the autumn clock change must be distinguishable.
export const time = (x: string,exact=false) => {
  const instant = new Date(x);
  const result = (exact?hhmmss:hhmm).format(instant);
  if (result.startsWith("02:") && instant.getUTCMonth()===9 && instant.getUTCDay()===0) {
    const value=hhmm.format(instant);
    if (value===hhmm.format(new Date(+instant+3600000))) return result+" MESZ";
    if (value===hhmm.format(new Date(+instant-3600000))) return result+" MEZ";
  }
  return result;
};
export const stamp = (x?: string|null) => x ? date(x)+" · "+time(x) : "–";
export const dayNames = ["Mo","Di","Mi","Do","Fr","Sa","So"];
export const dayLabels = ["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"];
export const windowLabel = (lo: string,hi: string) => {
  const last = new Date(Date.parse(hi)-1).toISOString();
  return keyDay(lo)===keyDay(last) ? weekday(lo) : date(lo)+" – "+date(last);
};
export const timeRange = (lo: string,hi: string,exact=false) => {
  const sec = exact && (new Date(lo).getUTCSeconds()!==0 || new Date(hi).getUTCSeconds()!==0);
  return time(lo,sec)+"–"+time(hi,sec);
};
export function duration(n?: number|null) {
  if (n == null) return "–";
  if (n<60) return count(n)+" s";
  const minutes = Math.round(n/60);
  return minutes<60 ? minutes+" Min." : Math.floor(minutes/60)+" Std. "+(minutes%60 ? minutes%60+" Min." : "");
}
export function ago(x:string,now:string) {
  const s = Math.max(0,Math.floor((Date.parse(now)-Date.parse(x))/1000));
  return s<5 ? "gerade eben" : s<60 ? "vor "+s+" s" : s<3600 ? "vor "+Math.floor(s/60)+" Min." : stamp(x);
}
export const metrics: Record<Metric,string> = {
  concurrent:"Gleichzeitig aktiv", active:"Eindeutig aktiv", starts:"Gestartete Übungen",
  finishes:"Abgeschlossene Übungen", registrations:"Registrierungen"
};
export const periods: Record<Period,string> = {
  today:"Heute", yesterday:"Gestern", week:"Letzte 7 Tage", month:"Letzte 30 Tage", custom:"Eigener Zeitraum"
};
export const formats = {
  questions:"Übungsfragen", past:"Altfragen", self:"Selbsttest", practice:"Kurztraining", daily:"Tagesrunde", random:"Zufallsrunde"
};
export const modes = { training:"Training", exam:"Prüfung", review:"Wiederholung" };
export const statuses: Record<Status,string> = { active:"Aktiv",idle:"Inaktiv",recent:"Zuletzt aktiv" };
export const areas = {
  quiz:"Übungen", exercises:"Übungsfragen", past:"Altfragen", home:"Übersicht", result:"Auswertung",
  training:"Training", progress:"Lernfortschritt", documents:"Unterlagen", other:"ATLAS", account:"Registrierung"
};
export function description(item:Context) {
  return item.title || (item.area ? areas[item.area] : "ATLAS");
}
export function blockName(id?:string) {
  if (!id) return "";
  const block = registeredBlock(id);
  return block ? `J${block.year} · Block ${block.number}` : id==="mixed" ? "Blockübergreifend" : id;
}
export function modeName(item:Context) {
  return item.mode ? modes[item.mode] : "–";
}
const selections={single:"Einzelfrage",random:"Zufall",wrong:"Fehler",marked:"Markiert",adaptive:"Adaptiv",unseen:"Neue Fragen",weak:"Schwächen"};
export function contextName(item:Context) {
  if (!item.kind) return item.area ? areas[item.area] : "";
  return [formats[item.kind],item.quick ? selections[item.quick] : null,blockName(item.block) || item.exam].filter(Boolean).join(" · ");
}
export function activityColor(value:number,max:number) {
  const intensity = max>0 ? Math.sqrt(value/max) : 0;
  return "color-mix(in srgb, var(--usage-ink) "+(value===0?0:Math.round(12+88*intensity))+"%, var(--usage-empty))";
}
export const percent = (n:number,d:number) => d>0 ? count(Math.round(100*n/d))+" %" : "–";

export const areaName = (item: Context) => item.area ? areas[item.area] : "ATLAS";
