"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, CirclePause, Play, RefreshCw, RotateCcw, X } from "lucide-react";
import { AtlasDialog } from "@/components/ui/AtlasDialog";
import type { Drill, Entry, Filters, Live, OpenPerson, Parameters, Status } from "@/lib/activity/reports";
import { ago, areaName, contextName, count, description, duration, fullDate, keyDay, modeName, stamp, statuses, time, timeRange, windowLabel } from "./format";
import { Avatar, Pages, ReadState, StatusText, useReport } from "./shared";
import s from "./Activity.module.css";

function textFor(entry:Entry) {
  const what=description(entry);
  switch(entry.event) {
    case "estimated":return "Sitzungsende geschätzt";
    case "open":return "ATLAS genutzt · "+areaName(entry);
    case "start":return what+" gestartet";
    case "restart":return what+" neu gestartet";
    case "resume":return what+" fortgesetzt";
    case "finish":return what+" abgeschlossen";
  }
}
const icons={open:ArrowUpRight,estimated:CirclePause,start:Play,restart:RotateCcw,resume:Play,finish:Check};

export function Timeline({entries,onPerson}:{entries:Entry[];onPerson?:OpenPerson}) {
  const list=useRef<HTMLDivElement>(null);
  const position=useRef<{id:string;offset:number} | undefined>(undefined);
  const remember=()=>{
    if(!list.current || !list.current.scrollTop){position.current=undefined;return;}
    const box=list.current.getBoundingClientRect();
    const items=Array.from(list.current.querySelectorAll<HTMLElement>("[data-entry]"));
    const item=items.find(row=>row.getBoundingClientRect().bottom>box.top);
    if(item)position.current={id:item.dataset.entry!,offset:item.getBoundingClientRect().top-box.top};
  };
  useLayoutEffect(()=>{
    if(!onPerson || !list.current || !position.current) return;
    const current=position.current;
    const item=Array.from(list.current.querySelectorAll<HTMLElement>("[data-entry]")).find(row=>row.dataset.entry===current.id);
    if (item) list.current.scrollTop+=item.getBoundingClientRect().top-list.current.getBoundingClientRect().top-current.offset;
  },[entries,onPerson]);
  if(!entries.length)return <p className={s.empty}>Keine Ereignisse in dieser Auswahl.</p>;
  return <div ref={list} onScroll={remember} className={onPerson?s.feed:s.timeline}>
    {entries.map((entry,i)=>{
      const Icon=icons[entry.event];
      const row=<><time dateTime={entry.at} title={stamp(entry.at)}>{time(entry.at)}</time>
        <span className={s.eventSymbol} data-event={entry.event}><Icon size={13}/></span>
        <span>{onPerson && <strong>{entry.name}</strong>}{textFor(entry)}
          {!onPerson && entry.kind && <small>{contextName(entry)} · {modeName(entry)}</small>}</span></>;
      return <div key={entry.id} data-entry={entry.id}>
        {(!i || keyDay(entries[i-1].at)!==keyDay(entry.at)) && <h4>{fullDate(entry.at)}</h4>}
        {onPerson ? <button type="button" className={s.event}
          onClick={e=>onPerson({id:entry.person,name:entry.name,year:null},e.detail?"pointer":"keyboard")}>{row}</button> :
          <div className={s.event}>{row}</div>}
      </div>;
    })}
  </div>;
}

export function DetailList({params,onPerson,compact=false}:{params:Parameters;onPerson:OpenPerson;compact?:boolean}) {
  const [expanded,expand]=useState(!compact);
  const [page,setPage]=useState(0);
  const result=useReport("details",{...params,page});
  const rows=result.data?.rows;
  const missing=result.data?.coverage && params.metric!=="registrations" &&
    Date.parse(params.to || result.data.to)<=Date.parse(result.data.coverage);
  const exercises=params.metric==="starts" || params.metric==="finishes";
  return <ReadState state={result} title="Details">
    {missing ? <p className={s.empty}>Für diesen Zeitraum liegen keine Messwerte vor.</p> : rows && <>
      <div className={s.listTop}><span>{count(rows.total)} {exercises?"Runden":params.hour!=null?"Personen pro Tag":"Personen"}</span>
        <span>{exercises?"Dauer geschätzt":"Europe/Zurich"}</span></div>
      {rows.items.length>0 ? <ul className={s.detailList}>
        {rows.items.slice(0,expanded?25:5).map(row=><li key={row.id+row.at+row.roundId}>
          <button type="button" onClick={e=>onPerson(row,e.detail?"pointer":"keyboard")}>
            <span className={s.identity}><Avatar name={row.name}/><span><strong>{row.name}</strong>
              <small>{row.year?row.year+". Studienjahr":"Jahr offen"}</small></span></span>
            <span><strong>{description(row)}</strong>
              {row.kind && <small>{contextName(row)} · {modeName(row)}</small>}
              {row.roundId && <small>{row.restart?"Neustart":"Start"} {stamp(row.started)} · {row.resumes}× fortgesetzt</small>}</span>
            <span>{row.roundId ? <><strong>{row.completed?"Abgegeben":"Offen"} · {duration(row.seconds)}</strong>
              <small>{row.completed?stamp(row.completed):"Noch keine Abgabe"}</small></> :
              <small>{stamp(row.at)}</small>}</span><ChevronRight size={15}/>
          </button>
        </li>)}
      </ul> : <p className={s.empty}>Keine passenden Einträge.</p>}
      {compact && rows.items.length>5 && <button className={s.link} type="button" aria-expanded={expanded}
        onClick={()=>expand(!expanded)}>{expanded?"Weniger anzeigen":"Weitere Runden anzeigen"}</button>}
      {expanded && <Pages page={page} total={rows.total} setPage={setPage}/>}
    </>}
  </ReadState>;
}
export function DetailSheet({detail,filters,dismiss,onPerson}:{detail:Drill;filters:Filters;dismiss:()=>void;onPerson:OpenPerson}) {
  const {label,summary,...options}=detail;
  const dateLabel=detail.from && detail.to ? windowLabel(detail.from,detail.to)+
    (keyDay(detail.from)===keyDay(detail.to)?" · "+timeRange(detail.from,detail.to,true)+" Uhr":"") : "";
  return <AtlasDialog className={s.sheet} label={label} onDismiss={dismiss}>
    {close=><div className={s.root}>
      <div className={s.modalHeading}>
        <div><h2>{label}</h2>{dateLabel && <p>{dateLabel}</p>}</div>
        <button type="button" aria-label="Details schliessen" onClick={close} className={s.square}><X size={19}/></button>
      </div>
      {summary && <p className={s.note}><strong>{summary}</strong></p>}
      {detail.hour!=null && <p className={s.note}>Alle erfassten Vorkommen dieser Stunde. Personen erscheinen pro Tag einmal, Übungsstarts einzeln.</p>}
      <DetailList params={{...filters,...options}} onPerson={onPerson}/>
    </div>}
  </AtlasDialog>;
}

export function LiveActivity({filters,onPerson,paused}:{filters:Filters;onPerson:OpenPerson;paused:boolean}) {
  const [status,choose]=useState<Status>("active");
  const [page,go]=useState(0);
  const state=useReport("live",{...filters,page,status},20000,paused);
  const data=state.data;
  return <ReadState state={state} title="Live-Aktivität">
    {data?.live && <LiveContent data={data} pending={state.pending} go={go} status={status} page={page}
      choose={next=>{choose(next);go(0)}} refresh={state.refresh} onPerson={onPerson}/>}
  </ReadState>;
}
function LiveContent({data,pending,status,page,choose,go,refresh,onPerson}:{
  data:Live; pending:boolean; status:Status;page:number;
  choose:(s:Status)=>void; go:(i:number)=>void;refresh:()=>void;onPerson:OpenPerson
}) {
  const {live,feed}=data;
  return <>
    <div className={s.liveTitle}>
      <h2><i/>{count(live.counts.active)} <span>jetzt aktiv</span></h2>
      <button type="button" onClick={refresh} disabled={pending} title="Aktualisieren">
        <span>Aktualisiert um {time(data.now,true)} Uhr</span><RefreshCw size={15} aria-hidden/>
      </button>
    </div>
    <div className={s.liveGrid}>
      <section className={s.panel} aria-label="Live-Präsenz">
        <div className={s.liveTabs}>
          {(Object.keys(statuses) as Status[]).map(k=><button type="button" key={k} aria-pressed={k===status}
            onClick={()=>choose(k)}>{statuses[k]} <span>{count(live.counts[k])}</span></button>)}
        </div>
        {status!=="active" && <p className={s.note}>{status==="idle" ? "Präsenz vor weniger als "+data.gap/60+" Minuten beendet." :
          "Letzte erfasste Sitzung innerhalb von 24 Stunden."}</p>}
        {live.items.length ? <>
          <div className={s.peopleHead} aria-hidden><span>Person</span><span>Lernbereich und Modus</span>
            <span>Sitzung</span><span>Letzte Aktivität</span></div>
          <ul className={s.liveRows}>
            {live.items.map(row=><li key={row.id}>
              <button type="button" onClick={e=>onPerson(row,e.detail?"pointer":"keyboard")}>
                <span className={s.identity}><Avatar name={row.name}/><span><strong>{row.name}</strong>
                  <small>{row.year?row.year+". Studienjahr":"Jahr offen"}</small></span></span>
                <span><strong>{description(row)}</strong><small>{row.kind?contextName(row)+" · "+modeName(row):<StatusText status={row.status}/>}</small></span>
                <span><strong>≈ {duration(row.seconds)}</strong><small>{row.status==="active"?"seit ":"ab "}{time(row.since)}</small></span>
                <span><strong>{row.last?ago(row.last,data.now):"–"}</strong><small>{row.last?time(row.last,true)+" Uhr":"Keine Eingabe im Messzeitraum"}</small></span>
                <ChevronRight size={15}/>
              </button>
            </li>)}
          </ul>
        </>:<p className={s.empty}>{status==="active"?"Zurzeit ist hier niemand aktiv.":"Keine Personen in dieser Auswahl."}</p>}
        <Pages page={page} total={live.total} setPage={go}/>
      </section>
      <section className={s.panel} aria-label="Aktuelle Ereignisse">
        <div className={s.heading}><div><h2>Letzte Ereignisse</h2><p>Aus den letzten 24 Stunden</p></div></div>
        <Timeline entries={feed.items} onPerson={onPerson}/>
      </section>
    </div>
    <p className={s.note}>Alle 20 Sekunden aktualisiert · Die letzte Aktivität bezeichnet die letzte bestätigte Interaktion. Sitzungszeiten sind geschätzt.</p>
  </>;
}
