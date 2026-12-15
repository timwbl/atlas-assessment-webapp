"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { plusRequest, quotasChanged } from "@/lib/plusClient";
import { getProgress } from "@/lib/progressStore";
import type { Assessment } from "@/lib/types";
import { AtlasPageLoading } from "./AtlasPageLoading";
import { QuizEngine } from "./QuizEngine";

export function DailyQuiz({id}:{id:string}) {
  const [data,setData]=useState<Assessment>();
  const [error,setError]=useState("");
  const [warning,setWarning]=useState(false);
  useEffect(()=>{
    let active=true;
    if(getProgress(id).attempts.length){
      setError("Diese Runde ist abgeschlossen.");
      void plusRequest({kind:"finish",target:id}).catch(()=>undefined);
    }else void plusRequest({kind:"open",target:id}).then(res=>{
      if(!active)return;
      if(!res.assessment || res.assessment.id!==id)throw new Error("Runde nicht verfügbar.");
      setData(res.assessment);
    }).catch(err=>{if(active)setError(err.message);});
    return ()=>{active=false;};
  },[id]);
  function finish(){
    void plusRequest({kind:"finish",target:id}).then(()=>{
      setWarning(false);
      window.dispatchEvent(new Event(quotasChanged));
    }).catch(()=>setWarning(true));
  }
  if(error)return <main className="shell"><p>{error}</p><Link className="btn-primary" href="/train">Zum Training</Link></main>;
  if(!data)return <AtlasPageLoading/>;
  return <>{warning && <button className="btn-secondary" onClick={finish}>Rundenstatus erneut speichern</button>}
    <QuizEngine assessment={data} initialMode="training" resume onDailyFinish={finish}/></>;
}
