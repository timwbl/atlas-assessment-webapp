"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { AtlasDialog } from "../ui/AtlasDialog";
import { AtlasIcon, type AtlasIconName } from "../AtlasIcon";
import styles from "./ReleaseNotice.module.css";

const features: {icon:AtlasIconName;title:string;text:string}[] = [
  {icon:"chart",title:"Dein Prüfungsstand",text:"Unter «Fortschritt» siehst du pro Prüfung, was du schon beherrschst und was heute fällig ist."},
  {icon:"sync",title:"Adaptive 20er-Runden",text:"ATLAS mischt neue Fragen mit passenden Wiederholungen. Du kannst angeben, wie sicher du dir bist."},
  {icon:"book",title:"Persönliches Fehlerjournal",text:"Vergleiche deine Antworten und übe Fehler gezielt. Richtig gelöste Fragen wandern ins Archiv."},
  {icon:"target",title:"Schneller kreuzen",text:"Nutze A–E und Enter, streiche Antworten durch und melde unklare Fragen direkt im Quiz."}
];

export function ReleaseNotice({onDismiss}:{onDismiss:()=>void}) {
  const router=useRouter();
  const openOverview=useRef(false);
  return <AtlasDialog className={styles.panel} label="Neu in ATLAS 5.0" onDismiss={()=>{
    onDismiss();
    if(openOverview.current)router.push("/progress/exams");
  }}>
    {dismiss=><div className={styles.content}>
      <header className={styles.head}>
        <Image src="/icons/atlas-192.png" unoptimized alt="" width={44} height={44} />
        <h2>Neu in ATLAS 5.0</h2>
        <button type="button" aria-label="Schliessen" className={styles.close} onClick={dismiss}><AtlasIcon name="x" size={18} /></button>
      </header>
      <ul className={styles.list}>{features.map(({icon,title,text})=>
        <li key={icon}>
          <span aria-hidden="true" className={styles.icon}><AtlasIcon name={icon} size={21} /></span>
          <div><h3>{title}</h3><p>{text}</p></div>
        </li>)}</ul>
      <div className={styles.actions}>
        <button type="button" className="btn-primary" onClick={event=>{openOverview.current=true;dismiss(event);}}>Prüfungsübersicht öffnen</button>
        <button type="button" className={styles.done} onClick={dismiss}>Alles klar</button>
      </div>
    </div>}
  </AtlasDialog>;
}
