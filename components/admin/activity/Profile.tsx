"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { CalendarDay, Filters, Profile } from "@/lib/activity/reports";
import { activityColor, areas, formats, count, dayNames, duration, fullDate, pad, stamp, windowLabel } from "./format";
import { Coverage, Pages, ReadState, StatusText, useReport } from "./shared";
import { Timeline } from "./People";
import { ActiveFilters, PeriodSelect } from "./Controls";
import s from "./Activity.module.css";

function Calendar({days,chosen,choose}:{days:CalendarDay[];chosen?:CalendarDay;choose:(d?:CalendarDay)=>void}) {
  const [hover,show]=useState<CalendarDay>();
  const max=Math.max(1,...days.map(d=>d.seconds || 0));
  const offset=days.length ? (new Date(days[0].day+"T12:00:00Z").getUTCDay()+6)%7 : 0;
  const description=(day:CalendarDay)=>fullDate(day.at)+" · "+(day.seconds===null ? "Nicht erfasst" :
    duration(day.seconds)+(day.partial?" · teilweise":""));
  return <div>
    <h3>Aktivitätskalender</h3>
    <div className={s.calendar} onMouseLeave={()=>show(undefined)}>
      {dayNames.map(d=><span key={d}>{d}</span>)}
      {Array.from({length:offset},(_,i)=><i key={i}/>)}
      {days.map(day=><button type="button" key={day.day} aria-label={description(day)}
        data-empty={day.seconds===null} disabled={day.seconds===null}
        onMouseEnter={()=>show(day)} onFocus={()=>show(day)} onBlur={()=>show(undefined)}
        onClick={()=>choose(day.day===chosen?.day?undefined:day)}
        aria-pressed={day.day===chosen?.day}
        style={{backgroundColor:day.seconds===null?undefined:activityColor(day.seconds,max)}}/>)}
    </div>
    <p className={s.note}>{hover?description(hover):"Tag wählen, um den Verlauf zu filtern."}</p>
  </div>;
}

function Typical({profile:p,chosen,choose}:{profile:Profile["profile"];chosen?:number;choose:(hour?:number)=>void}) {
  const hours=Array.from({length:24},(_,hour)=>p.hours.find(h=>h.hour===hour)?.seconds ?? 0);
  const [hover,change]=useState<number>();
  const max=Math.max(...hours);
  const top=hover??chosen??hours.indexOf(max);
  return <div>
    <h3>Typische Lernzeiten</h3>
    <div className={s.histogram} role="group" aria-label="Lernverlauf nach Uhrzeit filtern"
      onMouseLeave={()=>change(undefined)}>
      {hours.map((n,i)=><button key={i} type="button" aria-pressed={chosen===i}
        onMouseEnter={()=>change(i)} onFocus={()=>change(i)} onBlur={()=>change(undefined)}
        tabIndex={i===(chosen??hours.indexOf(max))?0:-1}
        onKeyDown={e=>{
          const dir=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0;
          if(!dir)return;
          e.preventDefault();
          const target=dir<0?e.currentTarget.previousElementSibling:e.currentTarget.nextElementSibling;
          if(target instanceof HTMLButtonElement)target.focus();
        }}
        aria-label={pad(i)+":00 bis "+pad(i+1)+":00 Uhr · "+duration(n)}
        onClick={()=>choose(chosen===i?undefined:i)}>
        <i style={{height:n ? Math.max(4,100*n/max)+"%":"2px"}} data-strong={top===i && n>0}/>
        {i%6===0 && <small>{pad(i)}</small>}
      </button>)}
    </div>
    <p className={s.note}>{max?pad(top)+":00–"+pad(top+1)+":00 Uhr · "+duration(hours[top]):"Keine aktive Zeit erfasst"}</p>
    <h3>Häufige Bereiche</h3>
    <div className={s.areaNames}>{p.areas.slice(0,3).map((item,i)=><span key={item.label} title={duration(item.seconds)}>
      <small>{i+1}</small>{{...areas,...formats}[item.label]}</span>)}{!p.areas.length && "–"}</div>
  </div>;
}

function PersonalFeed({target,filters,day,hour,clear}:{
  target:string;filters:Filters;day?:CalendarDay;hour?:number;clear:()=>void
}) {
  const [page,go]=useState(0);
  const result=useReport("timeline",{...filters,target,page,profileHour:hour,from:day?.at,to:day?.end});
  const data=result.data;
  return <section className={s.personalFeed}>
    <div className={s.heading}><h3>Lernverlauf</h3>
      {(day || hour!=null) && <button type="button" className={s.link} onClick={clear}>
        {day?"Alle Tage":pad(hour!)+":00–"+pad(hour!+1)+":00 Uhr"} <X size={15}/></button>}</div>
    {hour!=null && <p className={s.note}>Ereignisse in dieser Stunde. Lesezeit kann über die Stundengrenze hinausreichen.</p>}
    <ReadState state={result} title="Lernverlauf">
      {data?.feed && <><Timeline entries={data.feed.items}/>
        <Pages page={page} more={data.feed.more} setPage={go}/></>}
    </ReadState>
  </section>;
}

export function PersonActivity({id,filters:initial,titles}:{id:string;filters:Filters;titles:ReadonlyMap<string,string>}) {
  const [filters,apply]=useState<Filters>(initial);
  const [day,choose]=useState<CalendarDay>();
  const [hour,pick]=useState<number>();
  const state=useReport("person",{...filters,target:id});
  const data=state.data;
  const p=data?.profile;
  const measured=p?.calendar.some(d=>d.seconds!=null);
  return <div className={s.root}>
    <div className={s.profilePeriod}>
      <div>{p?.current ? <StatusText status={p.current.status}/> : <span>Keine gemessene Aktivität</span>}
        {data && <small>{windowLabel(data.from,data.to)}</small>}</div>
      <PeriodSelect filters={filters} update={f=>{choose(undefined);pick(undefined);apply(f)}} now={data?.now} compact/>
    </div>
    <ActiveFilters filters={{...filters,includeStaff:undefined}} update={f=>{
      pick(undefined);choose(undefined);apply({...f,includeStaff:filters.includeStaff});
    }}/>
    <ReadState state={state} title="Profilaktivität">
      {p && data && <>
        <dl className={s.personalTimes}>
          <div><dt>Letzte Aktivität</dt><dd>{stamp(p.current?.last)}</dd></div>
          <div><dt>Letzte Anmeldung</dt><dd>{stamp(p.lastSignIn)}</dd></div>
          <div><dt>Aktive Zeit, geschätzt</dt><dd>{measured?duration(p.seconds):"–"}</dd></div>
        </dl>
        <dl className={s.personalStats}>
          {([["Aktive Tage",count(p.days)],["Sitzungen",count(p.sessions)],["In Übungen",duration(p.learning??0).replace(" Std."," h").replace(" Min."," min")],
            ["Gestartet",count(p.starts)],["Abgeschlossen",count(p.finishes)]] as const).map(([label,value])=>
              <div key={label}><dt>{label}</dt><dd>{measured?value:"–"}</dd></div>)}
        </dl>
        <div className={s.personalVisuals}>
          <Calendar days={p.calendar} chosen={day} choose={d=>{pick(undefined);choose(d)}}/>
          <Typical profile={p} chosen={hour} choose={h=>{choose(undefined);pick(h)}}/>
        </div>
        <PersonalFeed key={JSON.stringify([filters,day?.day,hour])} target={id} filters={filters} day={day} hour={hour} clear={()=>{choose(undefined);pick(undefined)}}/>
        {p.legacy.length>0 && <details className={s.legacy}>
          <summary>Frühere gespeicherte Versuche</summary>
          <p className={s.note}>Aus dem Lernfortschritt vor Messbeginn. Bis zu acht Einträge im gewählten Zeitraum aus den letzten 30 Tagen. Aktive Zeit und Präsenz sind für diese Versuche unbekannt.</p>
          {p.legacy.map(item=><p key={item.id}>{titles.get(item.catalog)||item.catalog} · {stamp(item.started)}{item.completed ? " bis "+stamp(item.completed) : " · Start einer gespeicherten Runde"}</p>)}
        </details>}
        <Coverage report={data}/>
      </>}
    </ReadState>
  </div>;
}
