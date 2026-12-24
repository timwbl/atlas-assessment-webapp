"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Metric, OpenDrill, Point, Series, Usage } from "@/lib/activity/reports";
import { count, date, keyDay, metrics, percent, time, timeRange, weekday, windowLabel } from "./format";
import s from "./Activity.module.css";

function peak(s:Series) { return s.peak?.value ?? (s.active==null ? null : 0); }

function Difference({n,previous,partial}:{n:number|null;previous?:number|null;partial?:boolean}) {
  if (partial) return <small>Teilzeitraum</small>;
  if (n==null || previous==null) return <small>Kein Vergleich</small>;
  const diff=n-previous;
  const sign=diff>0?"+":diff<0?"−":"";
  return <small data-change={Math.sign(diff)}>{sign}{count(Math.abs(diff))}
    {previous>0 && diff!==0 ? " · "+sign+percent(Math.abs(diff),previous) : diff===0 ? " · 0 %" : " · neu"}</small>;
}
export function Headlines({data,onLive,drill}:{data:Usage;onLive:()=>void;drill:OpenDrill}) {
  const {headline:h,series:a,previous:b}=data;
  const current = keyDay(data.now)===keyDay(new Date(Date.parse(data.to)-1).toISOString());
  const dayLabel = current ? "Heute aktiv" : "Aktiv am "+date(h.dayStart);
  return <div className={s.headlines} aria-label="Kennzahlen">
    <button onClick={onLive} type="button">
      <span>Jetzt aktiv</span><strong>{count(h.now)}</strong><small className={s.online}><i/>Live ansehen</small>
    </button>
    <button onClick={()=>drill({metric:"active",label:dayLabel,from:h.dayStart,to:data.to})} type="button">
      <span>{dayLabel}</span><strong>{count(h.day)}</strong><Difference n={h.day} previous={h.priorDay} partial={h.dayPartial}/>
    </button>
    <button onClick={()=>drill(a.peak ? {metric:"concurrent",label:"Höchste Auslastung",from:a.peak.at,to:a.peak.end}
      : {metric:"active",label:"Gleichzeitig aktiv"})} type="button">
      <span>Max. gleichzeitig</span><strong>{count(peak(a))}</strong>
      <Difference n={peak(a)} previous={b.partial?null:peak(b)} partial={a.partial}/>
    </button>
    {(["starts","finishes"] as const).map(m=><button key={m} type="button"
      onClick={()=>drill({metric:m,label:metrics[m],from:a.lo,to:a.hi})} aria-label={metrics[m]+", "+count(a[m])}>
      <span>{m==="starts"?"Gestartet":"Abgeschlossen"}</span><strong>{count(a[m])}</strong>
      <Difference n={a[m]} previous={b.partial?null:b[m]} partial={a.partial}/>
    </button>)}
    <button onClick={()=>drill({metric:"active",label:"In 7 Tagen aktiv",from:h.weekStart,to:data.to})} type="button">
      <span>In 7 Tagen aktiv</span><strong>{count(h.week)}</strong>
      <Difference n={h.week} previous={h.priorWeek} partial={h.weekPartial}/>
    </button>
  </div>;
}

// Build separate paths at holes. A missing measurement must not draw a line to zero.
function paths(values:(number|null)[],ceiling:number) {
  const x=(i:number)=>(i+.5)*1000/values.length;
  const y=(n:number)=>220-(n/ceiling)*220;
  const parts:{line:string;area:string}[]=[];
  for(let i=0;i<values.length;) {
    if (values[i]===null) {i++;continue;}
    const first=i;
    let line="M"+x(i)+" "+y(values[i]!);
    i++;
    while(i<values.length && values[i]!==null) {
      line+="L"+x(i)+" "+y(values[i]!);i++;
    }
    if(i===first+1) line+="h1";
    parts.push({line,area:line+"V220H"+x(first)+"Z"});
  }
  return parts;
}
function niceStep(n:number) {
  const raw=Math.max(1,n/4);
  const k=10**Math.floor(Math.log10(raw));
  return (raw/k<=1 ? 1 : raw/k<=2 ? 2 : raw/k<=2.5 ? 2.5 : raw/k<=5 ? 5 : 10)*k;
}
function ticks(points:Point[]) {
  const length=points.length;
  if(!length) return [];
  const days=new Set(points.map(p=>keyDay(p.at))).size;
  const slots=days>1 ? Math.ceil(days/7) : 0;
  let day=-1;
  return points.flatMap((p,i)=>{
    if(i>0 && keyDay(points[i-1].at)===keyDay(p.at)) {
      if(days===1 && i%Math.max(1,Math.ceil(length/7/6)*6)===0) return [{i,label:time(p.at)}];
      return [];
    }
    day++;
    if(i>0 && (day%slots || i/length>.96)) return [];
    return [{i,label:days===1?time(p.at):days<=7?weekday(p.at):date(p.at)}];
  });
}
function comparable(a:Series,b:Series) {
  // Align Zurich civil days and wall-clock starts, never shift a whole curve
  // by an hour on a clock change. Keep both occurrences of a repeated hour.
  const index=(p:Point,lo:string)=> {
    const d=(Date.parse(keyDay(p.at))-Date.parse(keyDay(lo)))/86400000;
    return d+"-"+time(p.at).slice(0,5);
  };
  const groups=new Map<string,Point[]>();
  for(const p of b.points){
    const k=index(p,b.lo);groups.set(k,[...(groups.get(k) || []),p]);
  }
  return a.points.map(p=>groups.get(index(p,a.lo))?.shift());
}
const prompt="Mit Pfeiltasten einen Zeitpunkt wählen, mit Umschalt den Zeitraum erweitern und mit Eingabe öffnen.";
function metricLabel(m:Metric,p:Point) {
  if(m==="concurrent" && p.peakAt && p.peakEnd) return weekday(p.peakAt)+" · "+timeRange(p.peakAt,p.peakEnd,true);
  return weekday(p.at)+" · "+timeRange(p.at,p.end);
}
export function UsageChart({data,drill,metric,setMetric}:{data:Usage;drill:OpenDrill;metric:Metric;setMetric:(m:Metric)=>void}) {
  const [compare,toggleComparison]=useState(false);
  const [hover,pick]=useState<number|null>(null);
  const [start,brush]=useState<number|null>(null);
  const pointer = useRef<number|null>(null);
  const {series:a,previous:b}=data;
  const points=a.points, n=points.length;
  const values=points.map(p=>p[metric]);
  const prior = comparable(a,b);
  const reference = prior.map(p=>p?.[metric] ?? null);
  const canCompare = reference.some(x=>x!=null);
  const comparing=compare && canCompare;
  const max=Math.max(0,...values.map(x=>x??0));
  const winner=values.indexOf(max);
  const step=Math.ceil(niceStep(Math.max(max,...(comparing?reference.map(x=>x??0):[0]))));
  const ceiling=Math.max(4*step,Math.ceil(max/step)*step);
  const y=(v:number)=>100-100*v/ceiling;
  const x=(i:number)=>100*(i+.5)/n;
  const active=hover!==null && hover<n ? hover : -1;
  const selected=points[active];
  const isRange=active>=0 && start!=null && active!==start;
  const from=Math.min(active,start??active), to=Math.max(active,start??active);
  function open(i:number,j=i) {
    const lo=points[Math.min(i,j)],hi=points[Math.max(i,j)];
    if(!lo||!hi) return;
    if(i===j && metric==="concurrent" && lo.peakAt && lo.peakEnd) {
      drill({label:"Gleichzeitig aktiv",metric,from:lo.peakAt,to:lo.peakEnd});
    } else {
      if(i===j && lo[metric]==null) return;
      drill({label:metrics[metric],metric:metric==="concurrent"?"active":metric,from:lo.at,to:hi.end});
    }
  }
  function indexAt(e:PointerEvent<HTMLElement>) {
    const box=e.currentTarget.getBoundingClientRect();
    return Math.max(0,Math.min(n-1,Math.floor(n*(e.clientX-box.left)/box.width)));
  }
  function key(e:KeyboardEvent) {
    const idx=active<0?Math.max(0,winner):active;
    const k=e.key;
    if(k==="Escape"){brush(null);pick(null);return;}
    if(k==="Enter" || k===" "){
      e.preventDefault();open(start??idx,idx);brush(null);return;
    }
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(k))return;
    e.preventDefault();
    brush(e.shiftKey?start??idx:null);
    const next=k==="Home"?0:k==="End"?n-1:idx+((k==="ArrowLeft"||k==="ArrowDown")?-1:1);
    pick(Math.min(n-1,Math.max(0,next)));
  }
  const tickList=ticks(points);
  const pastLabel=windowLabel(b.lo,b.hi);
  return <section className={s.chart} aria-label="Nutzung im Zeitverlauf">
    <div className={s.heading}>
      <div>
        <label className={s.chartSelect}>
          <select aria-label="Diagrammwert" value={metric} onChange={e=>{setMetric(e.target.value as Metric);pick(null);brush(null)}}>
            {Object.entries(metrics).map(([id,label])=><option value={id} key={id}>{label}</option>)}
          </select><ChevronDown size={18} aria-hidden/>
        </label>
        <p>{windowLabel(a.lo,a.hi)} · {metric==="concurrent"?"Höchstwert":"Anzahl"} je {points.length>1 ?
          (Date.parse(points[1].at)-Date.parse(points[0].at))/60000===10?"10 Minuten":(Date.parse(points[1].at)-Date.parse(points[0].at))/3600000===1?"Stunde":"4 Stunden":"Zeitfenster"}</p>
      </div>
      <label className={s.compare} title={canCompare?pastLabel:"Keine vergleichbaren Daten"}>
        <input type="checkbox" checked={comparing} disabled={!canCompare} onChange={e=>toggleComparison(e.target.checked)}/>
        <span aria-hidden/><span>Vorzeitraum</span>
      </label>
    </div>
    {!values.some(v=>v!==null) ? <p className={s.empty}>Für diese Auswahl sind keine Messdaten verfügbar.</p> :
    <>
      <div className={s.plotFrame}>
        <div className={s.plot}>
          {Array.from({length:Math.floor(ceiling/step)+1},(_,i)=><div key={i} className={s.gridLine}
            style={{bottom:(100*i*step/ceiling)+"%"}}><span>{count(i*step)}</span></div>)}
          <svg aria-hidden="true" viewBox="0 0 1000 220" preserveAspectRatio="none" className={s.svg}>
            <defs>
              <linearGradient id="usage-fill" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".26"/><stop offset="1" stopColor="currentColor" stopOpacity=".035"/>
              </linearGradient>
            </defs>
            {comparing && paths(reference,ceiling).map(({line},i)=><path key={"ref"+i} d={line} className={s.reference}
              strokeWidth="1.7" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" fill="none"/>)}
            {paths(values,ceiling).map(({area,line},i)=><g key={i}>
              <path d={area} fill="url(#usage-fill)"/>
              <path d={line} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor" strokeWidth="2.25" fill="none"/>
            </g>)}
          </svg>
          {tickList.map(({i,label},j)=><span key={i} className={s.tick} data-short={j%2===0}
            style={{left:100*i/n+"%"}}><span>{label}</span><span>{label.includes(",") ? label.split(",")[0] : label}</span></span>)}
          {winner>=0 && max>0 && !selected && <>
            <i className={s.peakLine} style={{left:x(winner)+"%",top:y(max)+"%"}}/>
            <i className={s.dot} style={{left:x(winner)+"%",top:y(max)+"%"}}/>
          </>}
          <div className={s.interaction} role="slider" tabIndex={0} aria-label={metrics[metric]+". "+prompt}
            aria-valuemin={0} aria-valuemax={Math.max(0,n-1)} aria-valuenow={Math.max(0,active)}
            aria-valuetext={selected?metricLabel(metric,selected)+", "+count(selected[metric]):"Zeitpunkt auswählen"}
            onFocus={()=>{if(pointer.current===null)pick(Math.max(0,winner))}}
            onBlur={()=>{pick(null);brush(null)}} onKeyDown={key}
            onPointerMove={e=>{if(e.pointerType==="mouse"||pointer.current===e.pointerId)pick(indexAt(e))}}
            onPointerDown={e=>{if(e.button!==0)return;pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);pick(indexAt(e));brush(indexAt(e))}}
            onPointerUp={e=>{if(pointer.current!==e.pointerId)return;const i=indexAt(e);pointer.current=null;open(start??i,i);brush(null);pick(null)}}
            onPointerCancel={()=>{pointer.current=null;pick(null);brush(null)}}
            onPointerLeave={()=>{if(pointer.current===null)pick(null)}}/>
          {selected && <>
            {isRange && <div className={s.brush} style={{left:from*100/n+"%",width:(to-from+1)*100/n+"%"}}/>}
            <i className={s.guide} style={{left:x(active)+"%"}}/>
            {selected[metric]!=null && <i className={s.dot} style={{left:x(active)+"%",top:y(selected[metric]!)+"%"}}/>}
            <div role="tooltip" className={s.tooltip} data-right={x(active)>52} style={{left:x(active)+"%"}}>
              {isRange ? <>{date(points[from].at)} · {time(points[from].at)}<br/>{date(points[to].end)} · {time(points[to].end)}</> : <>
                <span>{metricLabel(metric,selected)}</span>
                <strong>{count(selected[metric])} {metrics[metric].toLocaleLowerCase("de-CH")}</strong>
                {selected.partial && metric!=="registrations" && <span>Zum Teil erfasst</span>}
                {comparing && <span>Vorzeitraum · {count(reference[active])}</span>}
              </>}
            </div>
          </>}
        </div>
      </div>
      <div className={s.chartFoot}>
        {winner>=0 && max>0 ? <button type="button" onClick={()=>open(winner)} className={s.peak}>
          <i/><strong>Spitze {count(max)}</strong><span>{metricLabel(metric,points[winner])} Uhr</span><ChevronRight size={15}/>
        </button> : <span>Keine Treffer im gemessenen Zeitraum</span>}
        {comparing ? <span className={s.prior}>Vergleich · {pastLabel}{b.partial?" · teilweise":""}</span> :
          <span className={s.helper}>Zeitpunkt wählen oder Bereich aufziehen</span>}
      </div>
    </>}
  </section>;
}

export function HeatLegend({max}:{max:number}) {
  return <span className={s.legend}>0{[0,1,2,3,4].map(i=><i key={i} style={{background:"color-mix(in srgb, var(--usage-ink) "+25*i+"%, var(--usage-empty))"}}/>)}{max>0?max.toLocaleString("de-CH",{maximumFractionDigits:2}):"0"}</span>;
}
