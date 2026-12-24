"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, ListFilter, X } from "lucide-react";
import { AtlasDialog } from "@/components/ui/AtlasDialog";
import type { Filters, Period } from "@/lib/activity/reports";
import { blockName, formats, keyDay, modes, periods } from "./format";
import s from "./Activity.module.css";

type Props={filters:Filters; update:(f:Filters)=>void};
const years=Object.fromEntries([1,2,3,4,5,6].map(n=>[n,n+". Studienjahr"]));
const blocks=Object.fromEntries(["","j2-"].flatMap(prefix=>Array.from({length:prefix?6:9},(_,i)=>{
  const id=prefix+"block"+(i+1);return [id,blockName(id)];
})));
const fields = [
  ["year","Studienjahr",{...years,unknown:"Ohne Angabe"}],
  ["semester","Semester",{hs:"Herbstsemester",fs:"Frühlingssemester"}],
  ["block","Block",{...blocks,mixed:"Blockübergreifend"}],
  ["exam","Prüfung",{eMC1:"eMC1",eMC2:"eMC2",eMC3:"eMC3",eMC4:"eMC4",EKP:"EKP"}],
  ["kind","Übungsart",formats],["mode","Lernmodus",modes]
] as const;
function FormSheet({title,children,close,apply,submitLabel}:{title:string;children:ReactNode;close:()=>void;apply:()=>void;submitLabel:string}) {
  return <AtlasDialog label={title} className={s.formSheet} onDismiss={close}>
    {dismiss=><form className={s.root} onSubmit={e=>{e.preventDefault();apply();dismiss()}}>
      <div className={s.modalHeading}><h2>{title}</h2><button className={s.square} type="button" aria-label="Schliessen" onClick={dismiss}><X size={18}/></button></div>
      {children}
      <div className={s.formActions}>
        <button type="button" className="btn-secondary" onClick={dismiss}>Abbrechen</button>
        <button type="submit" className="btn-primary">{submitLabel}</button>
      </div>
    </form>}
  </AtlasDialog>;
}
export function PeriodSelect({filters,update,now,compact=false}:{now?:string;compact?:boolean}&Props) {
  const end=keyDay(now||Date.now());
  const start=keyDay(Date.parse(end)-29*86400000);
  const [dates,set]=useState<{start:string;end:string}>();
  const change=(period:Period)=>{
    if(period==="custom")set({start:filters.start||start,end:filters.end||end});
    else update({...filters,period,start:undefined,end:undefined});
  };
  return <>
    <div className={s.period} data-compact={compact}>
      <CalendarDays size={16} aria-hidden/>
      <select aria-label="Zeitraum" value={filters.period} onChange={e=>change(e.target.value as Period)}>
        {Object.entries(periods).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
      <ChevronDown size={15} aria-hidden/>
    </div>
    {filters.period==="custom" && <button type="button" className={s.link} onClick={()=>change("custom")}>Datum ändern</button>}
    {dates && <FormSheet title="Eigener Zeitraum" close={()=>set(undefined)} submitLabel="Anzeigen"
      apply={()=>update({...filters,period:"custom",...dates})}>
      <div className={s.formGrid}>
        <label>Von<input type="date" required value={dates.start} min={start} max={dates.end || end}
          onChange={e=>set({...dates,start:e.target.value})}/></label>
        <label>Bis<input type="date" required value={dates.end} min={dates.start || start} max={end}
          onChange={e=>set({...dates,end:e.target.value})}/></label>
      </div>
      <p className={s.note}>Beide Tage eingeschlossen · Ortszeit Zürich</p>
    </FormSheet>}
  </>;
}
export function FilterButton({filters,update}:Props) {
  const [form,set]=useState<Filters>();
  const n=fields.filter(([key])=>filters[key]).length+Number(!!filters.includeStaff)+Number(!!filters.exercise);
  return <>
    <button type="button" className={s.control} data-selected={n>0} onClick={()=>set(filters)}>
      <ListFilter size={16}/>Filter{n>0?" · "+n:""}
    </button>
    {form && <FormSheet title="Nutzung filtern" close={()=>set(undefined)} apply={()=>update({...form,exercise:form.exercise?.trim()||undefined})} submitLabel="Filter anwenden">
      <div className={s.formGrid}>
        <label style={{gridColumn:"1 / -1"}}>Übung oder Katalog
          <input type="search" placeholder="Titel oder Kürzel eingeben" maxLength={100} value={form.exercise || ""}
            onChange={e=>set({...form,exercise:e.target.value})}/>
        </label>
        {fields.map(([key,title,options])=><label key={key}>{title}
          <select aria-label={title} value={form[key]||""} onChange={e=>set({...form,[key]:e.target.value||undefined})}>
            <option value="">Alle</option>{Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select>
        </label>)}
      </div>
      <label className={s.check}><input type="checkbox" checked={!!form.includeStaff}
        onChange={e=>set({...form,includeStaff:e.target.checked})}/>Admin- und Testkonten einbeziehen</label>
      <button type="button" className={s.link} onClick={()=>set({period:form.period,start:form.start,end:form.end})}>Filter zurücksetzen</button>
    </FormSheet>}
  </>;
}
export function ActiveFilters({filters,update}:Props){
  if (!filters.exercise && !filters.includeStaff && !fields.some(([k])=>filters[k])) return null;
  return <div className={s.activeFilters}>
    {fields.map(([key,title,options])=>filters[key] && <button key={key} type="button"
      onClick={()=>update({...filters,[key]:undefined})} title={title+" entfernen"}>
      {(options as Record<string,string>)[filters[key]!]} <X size={14}/></button>)}
    {filters.exercise && <button type="button" onClick={()=>update({...filters,exercise:undefined})}>
      «{filters.exercise}» <X size={14}/></button>}
    {filters.includeStaff && <button type="button" onClick={()=>update({...filters,includeStaff:false})}>Mit Admin- und Testkonten <X size={14}/></button>}
  </div>;
}
