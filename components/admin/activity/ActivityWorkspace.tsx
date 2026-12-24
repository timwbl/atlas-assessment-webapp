"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import type { Drill, Filters, Metric, OpenDrill, OpenPerson } from "@/lib/activity/reports";
import { ActiveFilters, FilterButton, PeriodSelect } from "./Controls";
import { Heatmap } from "./Heatmap";
import { Breakdowns, Continuity, History } from "./Insights";
import { DetailSheet, LiveActivity } from "./People";
import { Coverage, ReadState, useReport } from "./shared";
import { Headlines, UsageChart } from "./UsageChart";
import s from "./Activity.module.css";

const tabs={overview:"Übersicht",live:"Live-Aktivität",history:"Nutzungsverlauf",manage:"Nutzerverwaltung"};
const compactTabs={overview:"Übersicht",live:"Live",history:"Verlauf",manage:"Konten"};
type Tab=keyof typeof tabs;
function selectedTab():Tab {
  const tab=typeof window!=="undefined"?window.location.hash.split("/")[1]:"";
  return tab==="manage" || tab==="live" || tab==="history" ? tab : "overview";
}

export function ActivityWorkspace({directory,onPerson,paused,filters,update,revision}:{
  directory:ReactNode; onPerson:OpenPerson; paused:boolean; filters:Filters; update:(next:Filters)=>void; revision:number
}) {
  const [view,change]=useState<Tab>(selectedTab);
  const [detail,open]=useState<Drill>();
  const [measuredAt,remember]=useState<string>();
  const navigate=useCallback((next:Tab)=>{
    change(next);open(undefined);
    window.history.replaceState(window.history.state,"","#users"+(next==="overview"?"":"/"+next));
  },[]);
  useEffect(()=>{
    const sync=()=>{change(selectedTab());open(undefined)};
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  const manage=view==="manage";
  return <div className={s.root}>
    <div className={s.toolbar}>
      <nav className={s.tabs} aria-label="Nutzerbereiche">
        {(Object.keys(tabs) as Tab[]).map(id=><button type="button" key={id}
          aria-current={view===id?"page":undefined} onClick={()=>navigate(id)}>
          <span>{tabs[id]}</span><span className={s.compactTab}>{compactTabs[id]}</span>
        </button>)}
      </nav>
      <div className={s.tools}>
        {view!=="live" && <PeriodSelect filters={filters} update={update} now={measuredAt}/>}
        {!manage && <FilterButton filters={filters} update={update}/>}
      </div>
    </div>
    {!manage && <ActiveFilters filters={filters} update={update}/>}
    {manage ? directory : view==="live" ?
      <LiveActivity key={JSON.stringify(filters)+revision} filters={filters} onPerson={onPerson} paused={paused}/> :
      <Analytics key={view+revision} view={view} filters={filters} onLive={()=>navigate("live")}
        drill={open} onPerson={onPerson} remember={remember} paused={paused || !!detail}/>}
    {detail && <DetailSheet filters={filters} onPerson={onPerson} detail={detail} dismiss={()=>open(undefined)}/>}
  </div>;
}

function Analytics({filters,view,onLive,drill,onPerson,remember,paused}:{
  filters:Filters;view:"overview"|"history";onLive:()=>void;drill:OpenDrill;onPerson:OpenPerson;
  remember:(now:string)=>void;paused:boolean
}) {
  const [metric,choose]=useState<Metric>(view==="overview"?"concurrent":"starts");
  const state=useReport(view,filters,view==="overview"?120000:0,paused);
  const data=state.data;
  useEffect(()=>{if(data) remember(data.now)},[data,remember]);
  return <ReadState state={state}>
    {data?.series && <>
      <section className={s.primary} aria-label="Nutzungsanalyse">
        {view==="overview" && <Headlines data={data} onLive={onLive} drill={drill}/>}
        <UsageChart key={JSON.stringify(filters)} data={data} drill={drill} metric={metric} setMetric={choose}/>
      </section>
      {view==="overview" ? <>
        <Heatmap key={JSON.stringify(filters)} cells={data.heat} drill={drill}/>
        <Continuity data={data} drill={drill}/>
        <Breakdowns data={data} drill={drill}/>
      </> : <History data={data} filters={filters} drill={drill} onPerson={onPerson}/>}
      <div className={s.bottom}>
        <Coverage report={data}/>
        <button type="button" className={s.control} disabled={state.pending} onClick={state.refresh}><RotateCw size={15}/>Aktualisieren</button>
      </div>
    </>}
  </ReadState>;
}
