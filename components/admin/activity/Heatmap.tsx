"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Cell, HeatMetric, OpenDrill } from "@/lib/activity/reports";
import { activityColor, dayLabels, dayNames, pad, precise } from "./format";
import { HeatLegend } from "./UsageChart";
import s from "./Activity.module.css";

const labels:Record<HeatMetric,string> = {concurrent:"Ø gleichzeitig aktiv",active:"Aktive Personen",starts:"Übungsstarts"};
const hours=Array.from({length:24},(_,i)=>i);
const cellLabel=(day:number,hour:number)=>dayLabels[day-1]+" · "+pad(hour)+":00–"+pad(hour+1)+":00";
const cellStats=(c:Cell)=>precise(c.concurrent)+" gleichzeitig · "+precise(c.active)+" aktiv · "+precise(c.starts)+" Starts";

export function Heatmap({cells,drill}:{cells:Cell[];drill:OpenDrill}) {
  const [metric,choose]=useState<HeatMetric>("concurrent");
  const [selected,show]=useState<Cell>();
  const [cursor,move]=useState(()=>cells.length ? (cells[0].day-1)*24+cells[0].hour : 0);
  const grid=useRef<HTMLDivElement>(null);
  const index=new Map(cells.map(c=>[(c.day-1)*24+c.hour,c]));
  const max=Math.max(0,...cells.map(c=>c[metric]));
  const partial=cells.some(c=>c.partial);
  return <section className={s.panel} aria-label="Aktivität pro Wochentag und Stunde">
    <div className={s.heading}>
      <div><h2>Aktivität im Wochenverlauf</h2><p>Durchschnitt nach Wochentag und Stunde</p></div>
      <label className={s.choice}>
        <select value={metric} aria-label="Wert der Heatmap" onChange={e=>choose(e.target.value as HeatMetric)}>
          {Object.entries(labels).map(([key,title])=><option key={key} value={key}>{title}</option>)}
        </select><ChevronDown size={15}/>
      </label>
    </div>
    {cells.length ? <>
    <div className={s.heatScroller}>
      <div className={s.heat} ref={grid} onMouseLeave={()=>show(undefined)}>
        <div className={s.heatRow} aria-hidden><span/>{hours.map(h=><span key={h} data-hour={pad(h)}>{h%2===0?pad(h):""}</span>)}</div>
        {dayNames.map((day,d)=><div key={day} className={s.heatRow}>
          <span>{day}</span>
          {hours.map(hour=>{
            const i=d*24+hour,c=index.get(i);
            const label=cellLabel(d+1,hour);
            return <button key={i} type="button" data-cell={i} data-partial={c?.partial} data-empty={!c}
              tabIndex={i===cursor?0:-1} aria-disabled={!c}
              aria-label={label+" · "+(c?cellStats(c)+" · "+c.samples+" erfasste Tage"+(c.partial?" · teilweise":""):"Nicht gemessen")}
              style={{backgroundColor:c?activityColor(c[metric],max):undefined}}
              onMouseEnter={()=>show(c)} onFocus={()=>{move(i);show(c)}} onBlur={()=>show(undefined)}
              onKeyDown={e=>{
                const vertical=window.matchMedia("(max-width: 760px)").matches;
                const delta:Record<string,number>=vertical
                  ? {ArrowLeft:-24,ArrowRight:24,ArrowUp:-1,ArrowDown:1,Home:-hour,End:23-hour}
                  : {ArrowLeft:-1,ArrowRight:1,ArrowUp:-24,ArrowDown:24,Home:-hour,End:23-hour};
                if(!(e.key in delta))return;
                e.preventDefault();const next=Math.min(167,Math.max(0,i+delta[e.key]));
                grid.current?.querySelector<HTMLButtonElement>('[data-cell="'+next+'"]')?.focus();
              }}
              onClick={()=>{if(c)drill({label,summary:"Ø "+cellStats(c)+" · "+c.samples+(c.samples===1?" Tag":" Tage")+(c.partial?" · teilweise erfasst":""),metric:metric==="starts"?"starts":"active",weekday:d+1,hour})}}>
              {c?.partial && <i/>}
            </button>;
          })}
        </div>)}
      </div>
    </div>
    <div className={s.heatFoot}>
      {selected ? <span role="tooltip"><strong>{cellLabel(selected.day,selected.hour)}</strong> · {cellStats(selected)} · {selected.samples} {selected.samples===1?"Tag":"Tage"}{selected.partial?" · teilweise":""}</span> :
        <span>{partial && <><i/> Zeitfenster teilweise erfasst · </>}Leere Felder ohne Messung</span>}
      <HeatLegend max={max}/>
    </div></> : <p className={s.empty}>Keine erfassten Stunden in diesem Zeitraum.</p>}
  </section>;
}
