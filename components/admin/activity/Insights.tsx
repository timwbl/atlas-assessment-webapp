"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import type { Filters, Group, OpenDrill, OpenPerson, Usage } from "@/lib/activity/reports";
import { blockName, count, date, duration, formats, percent, stamp } from "./format";
import { DetailList } from "./People";
import s from "./Activity.module.css";

const groupLabels: Record<Group["by"],string>={year:"Studienjahr",block:"Block",exam:"Prüfung",kind:"Angebot"};
function groupLabel({by,label}:Group) {
  if (by==="year")return label==="unknown"?"Ohne Angabe":label+". Studienjahr";
  if (by==="kind")return formats[label as keyof typeof formats] || label;
  return by==="block"?blockName(label):label;
}
function Popularity({data,drill,full}:{data:Usage;drill:OpenDrill;full?:boolean}) {
  const popular=data.insights.popular;
  return <section className={s.panel}>
    <div className={s.heading}><div><h2>Meistgestartete Übungen</h2>
      <p>Abgaben aus den angezeigten Starts</p></div></div>
    {popular.length ? <><div className={s.rankHead}><span>Katalog</span><span>Starts</span><span>Fertig</span></div>
      {popular.slice(0,full?12:5).map(item=><button type="button" className={s.rank} key={item.kind+item.id}
        onClick={()=>drill({metric:"starts",catalog:item.id,format:item.kind,label:item.title,from:data.from,to:data.to})}>
        <span><strong>{item.title}</strong><small>{formats[item.kind]}</small></span>
        <span>{count(item.starts)}</span><span>{count(item.finishes)}</span><ChevronRight size={15}/>
      </button>)}</>:<p className={s.empty}>Keine Übungsstarts in dieser Auswahl.</p>}
  </section>;
}
export function Breakdowns({data,drill,full=false}:{data:Usage;drill:OpenDrill;full?:boolean}) {
  const [by,set]=useState<Group["by"]>("year");
  const groups=data.insights.groups.filter(g=>g.by===by);
  return <div className={s.split}>
    <section className={s.panel}>
      <div className={s.heading}><div><h2>Aktive Personen</h2>
        <p>{by==="year"?"Nach Profilangabe":"Je Bereich einmal gezählt"}</p></div>
        <label className={s.choice}>
          <select value={by} aria-label="Aktivität gruppieren" onChange={e=>set(e.target.value as Group["by"])}>
            {Object.entries(groupLabels).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select><ChevronDown size={15}/>
        </label>
      </div>
      <div className={s.groups}>
        {groups.map(g=><button key={g.label} type="button" onClick={()=>drill({label:groupLabel(g),metric:"active",
          [by==="kind"?"format":by]:g.label,from:data.from,to:data.to})}>
          <span>{groupLabel(g)}</span><strong>{count(g.n)}</strong>
          <span className={s.track}><i style={{width:(100*g.n/(data.series.active||1))+"%"}}/></span>
        </button>)}
        {!groups.length && <p className={s.empty}>Für diese Auswahl liegen keine Zuordnungen vor.</p>}
      </div>
    </section>
    <Popularity data={data} drill={drill} full={full}/>
  </div>;
}
export function Continuity({data,drill}:{data:Usage;drill:OpenDrill}) {
  const insights=data.insights;
  const n=insights.cohort;
  const measured=data.series.active!==null;
  const enoughDays=insights.daily.filter(day=>day.active!==null).length>=3;
  return <section className={s.panel}>
    <div className={s.heading}><h2>Lernsitzungen und Abschlüsse</h2></div>
    <div className={s.statistics}>
      <button type="button" onClick={()=>drill({metric:"starts",label:"Gestartete Runden",from:data.from,to:data.to})}>
        <span>Abschlussquote <ArrowUpRight size={15}/></span>
        <strong>{percent(insights.closed,n)}</strong>
        <small>{measured ? count(insights.closed)+" von "+count(n)+" · "+count(n-insights.closed)+" offen" : "Ohne Messung"}</small>
      </button>
      <div><span>Aktive Sitzungsdauer</span><strong>{duration(insights.median)}</strong><small>Median · Ø {duration(insights.mean)}</small></div>
      <button type="button" onClick={()=>drill({metric:"active",label:"Aktive Personen",from:data.from,to:data.to})}>
        <span>Aktive Personen <ArrowUpRight size={15}/></span>
        <strong>{count(data.series.active)}</strong>
        <small>{measured ? count(insights.new)+" neu · "+count(insights.returning)+" wiederkehrend" : "Ohne Messung"}</small>
      </button>
      <div><span>An ≥ 3 Tagen aktiv</span>
        <strong>{enoughDays ? percent(insights.regular,insights.accounts) : "–"}</strong>
        <small>{enoughDays ? count(insights.regular)+" von "+count(insights.accounts)+" Konten" : "Ab drei erfassten Tagen"}</small></div>
    </div>
    <p className={s.note}>Die Quote ordnet jede Abgabe ihrem Start zu. Offene Runden bleiben im Nenner. Die geschätzte Sitzungsdauer enthält nur aktive Zeit im Zeitraum.</p>
  </section>;
}
export function History({data,drill,filters,onPerson}:{data:Usage;drill:OpenDrill;filters:Filters;onPerson:OpenPerson}) {
  const {headline:h,insights:d}=data;
  const [list,changeList]=useState<"starts"|"finishes">("starts");
  const max=Math.max(1,...d.daily.map(item=>item.active??0));
  const byContent=!!(filters.exercise || filters.block || filters.mode || filters.semester || filters.exam || filters.kind || filters.catalog);
  const missingGroup=byContent && data.series.active===null;
  // With a course filter, each rolling window selects a different set of accounts.
  // The selected period's group is not a denominator for the other windows.
  function share(from:string,n:number|null) {
    if(n===null) return "Ohne Messung";
    if(data.coverage && Date.parse(from)<Date.parse(data.coverage))return "Teilweise erfasst";
    if(byContent)return "Mit passender Nutzung";
    return d.accounts ? percent(n,d.accounts)+" der Konten" : "Keine Konten";
  }
  return <>
    <section className={s.panel}>
      <div className={s.heading}>
        <div><h2>Übungsrunden</h2><p>Über «Filter» kannst du eine bestimmte Übung suchen.</p></div>
        <div className={s.segment}>
          <button type="button" aria-pressed={list==="starts"} onClick={()=>changeList("starts")}>Gestartet</button>
          <button type="button" aria-pressed={list==="finishes"} onClick={()=>changeList("finishes")}>Abgegeben</button>
        </div>
      </div>
      <DetailList compact key={JSON.stringify([list,filters])} params={{...filters,metric:list,from:data.from,to:data.to}} onPerson={onPerson}/>
    </section>
    <Continuity data={data} drill={drill}/>
    <section className={s.panel}>
      <div className={s.heading}><div><h2>Konten und regelmässige Nutzung</h2><p>Stand {stamp(data.to)} · eindeutige Personen je Zeitfenster</p></div></div>
      <div className={s.statistics}>
        {([["1 Tag",h.day,h.dayStart],["7 Tage",h.week,h.weekStart],["30 Tage",data.month,data.monthStart]] as const).map(([label,n,from])=>
          <button key={label} type="button" onClick={()=>drill({metric:"active",label:"Aktiv · "+label,from,to:data.to})}>
            <span>{label} <ArrowUpRight size={15}/></span><strong>{count(n)}</strong>
            <small>{share(from,n)}</small>
          </button>)}
        <button type="button" disabled={missingGroup} onClick={()=>drill({metric:"registrations",label:"Neue Konten",from:data.from,to:data.to})}>
          <span>Neu registriert <ArrowUpRight size={15}/></span><strong>{count(missingGroup?null:data.series.registrations)}</strong>
          <small>{missingGroup?"Ohne Messung":count(d.accounts)+(byContent?" mit passender Nutzung":" Konten insgesamt")}</small>
        </button>
      </div>
      <details className={s.daily}>
        <summary>Entwicklung pro Tag</summary>
        <div><span>Datum</span><span>Aktiv</span><span>Konten gesamt</span></div>
        {d.daily.map(day=><button key={day.day} type="button" onClick={()=>drill({metric:"active",label:"Aktiv am "+date(day.at),from:day.at,to:day.end})}>
          <span>{date(day.at)}</span><span>{count(day.active)}{day.partial && day.active!=null?"*":""}
          <i style={{width:(day.active??0)/max*78+"%"}}/></span><span>{count(missingGroup?null:day.registered)}</span>
        </button>)}
      </details>
    </section>
    <Breakdowns data={data} drill={drill} full/>
  </>;
}
