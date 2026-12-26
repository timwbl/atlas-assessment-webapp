"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { DOWNLOAD_SEMESTERS, type SemesterId } from "@/lib/summaryDownloads";
import { studyProfileForLegacyId, type StudyYear } from "@/lib/studyProgram";
import { readTab, resolveTerm, termQuery, writeTab, type Term } from "@/lib/learningLocation";
import { getStoredSession } from "@/lib/supabaseClient";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { animateBlockGroup } from "./BlockBrowser";
import { AtlasDropdown } from "./ui/AtlasDropdown";

export function useExerciseTerm() {
  const {settings,hydrated} = useUserStudyContext();
  const params=useSearchParams();
  const path=usePathname();
  const owner=getStoredSession()?.user.id || "";
  const {year,semester}=resolveTerm(params,settings,readTab<Term>(owner,"term"));
  useEffect(()=>{
    if (hydrated && year && (params.has("year")||params.has("semester"))) writeTab(owner,"term",{year,semester});
  },[owner,params,year,semester,hydrated]);
  function select(value:StudyYear, term?:SemesterId) {
    if (term && term!==semester) animateBlockGroup(path.startsWith("/downloads") ? "files" : "exercises");
    const next={year:value,semester:term || ""} as Term;
    writeTab(owner,"term",next);
    window.history.replaceState(null,"",path+"?"+termQuery(next));
  }
  return {year,semester,select,owner,params} as const;
}

export function ExerciseTerm({term,compact=false}:{term:ReturnType<typeof useExerciseTerm>;compact?:boolean}) {
  const {year,semester,select}=term;
  const options=[
      ...DOWNLOAD_SEMESTERS.map(item=>({
        value:item.id as string,
        shortLabel:item.order+". Semester"+(compact?"":" · "+item.id.slice(0,2)+item.id.slice(-2)),
        label:item.order+". Semester · "+item.id.slice(0,2)+" "+item.id.slice(2)
      })),
      {value:"year3",label:"3. Studienjahr"},{value:"year4",label:"4. Studienjahr · EKP"}
    ];
  const value=semester || year || "";
  const current=options.find(item=>item.value===value);
  return <AtlasDropdown ariaLabel={current?"Fachsemester ändern, "+current.label:"Studienjahr und Fachsemester"}
    options={options}
    value={value} placeholder="Fachsemester wählen"
    onChange={(value:string)=>{
      const profile=studyProfileForLegacyId(value);
      if(profile)select(profile.studyYear,value as SemesterId);
      else if(value==="year3"||value==="year4")select(value);
    }} />;
}

export function ExerciseCatalogSection({semester,title,count,children}:{
  semester:string; title:string; count:string; children:ReactNode;
}) {
  return <section className="library-block-showcase" aria-label={title}>
    <div className="library-section-head">
      <div><div className="eyebrow">{semester}</div><h2>{title}</h2></div>
      <span className="pill">{count}</span>
    </div>
    <div className="catalog-card-grid">{children}</div>
  </section>;
}
