"use client";

import { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { BrandContext } from "./BrandContext";
import styles from "./ReadinessRing.module.css";

type Props={
  score:number;
  label:string;
  // An entry is consumed once in the initial document. A completed attempt
  // instead starts at its real previous score, including decreases.
  entryKey?:string;
  before?:number;
  size?:"small"|"detail"|"review";
};

export function ReadinessRing({score,label,entryKey,before,size="small"}:Props) {
  const {introActive,entryRings}=useContext(BrandContext);
  const id=useId();
  const [position,setPosition]=useState(score);
  const target=useRef(score);
  const drawing=useRef(false);
  const start=useRef<number | null>(null);
  // Follow a fresh score from the currently drawn arc, even mid-sweep.
  useLayoutEffect(()=>{
    target.current=score;
    if (!drawing.current) setPosition(score);
  },[score]);

  useLayoutEffect(()=>{
    if (introActive) return;
    const review=before!==undefined;
    if (start.current===null) {
      if (!review && (!entryKey || !entryRings || entryRings.has(entryKey))) return;
      if (!review && entryKey) entryRings?.add(entryKey);
      start.current=before ?? 0;
    }
    const from=start.current;
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || from===target.current) {
      setPosition(target.current);
      return;
    }
    drawing.current=true;
    setPosition(from);
    const duration=review ? 560 : 360;
    let frame=0;
    let previous=0, drawn=from;
    let began:number | undefined;
    const finish=()=>{
      cancelAnimationFrame(frame);
      drawing.current=false;
      setPosition(target.current);
      motion.removeEventListener("change",finish);
    };
    function step(time:number) {
      began ??= time;
      const t=Math.max(0,(time-began)/duration);
      if (t>=1) { finish(); return; }
      // Gentle acceleration into a longer, decelerating finish.
      const eased=1-Math.pow(1-t,3)*(1+3*t);
      drawn+=(target.current-drawn)*(eased-previous)/Math.max(Number.EPSILON,1-previous);
      previous=eased;
      setPosition(drawn);
      frame=requestAnimationFrame(step);
    }
    frame=requestAnimationFrame(step);
    motion.addEventListener("change",finish);
    return ()=>{
      cancelAnimationFrame(frame);
      motion.removeEventListener("change",finish);
      drawing.current=false;
    };
  },[before,entryKey,entryRings,introActive]);

  const shown=before===undefined ? score : Math.round(position);
  const arc=entryKey && introActive ? 0 : position;
  const gold=Math.round(arc)>=90;
  const blend=Math.min(1,arc/90);
  const hue=260-100*blend;
  return <div className={styles.ring} role="img" aria-label={label}
      data-size={size} data-gold={gold} data-drawing={drawing.current}>
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={`hsl(${hue+14} 86% 62%)`}/>
          <stop offset=".5" stopColor={`hsl(${hue} 89% ${52-10*blend}%)`}/>
          <stop offset="1" stopColor={`hsl(${hue-13} 84% ${48-12*blend}%)`}/>
        </linearGradient>
        <linearGradient id={id+"-gold"} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#af7010"/><stop offset=".32" stopColor="#efaf23"/>
          <stop offset=".54" stopColor="#ffe397"/><stop offset=".74" stopColor="#edb637"/>
          <stop offset="1" stopColor="#be800f"/>
        </linearGradient>
      </defs>
      <g fill="none" strokeWidth="5.5" transform="rotate(-90 40 40)">
        <circle cx="40" cy="40" r="35" stroke="var(--atlas-hairline)"/>
        {[id,id+"-gold"].map((gradient,i)=>
          <circle key={gradient} cx="40" cy="40" r="35" pathLength="100"
            stroke={`url(#${gradient})`} strokeDasharray="100 100" strokeDashoffset={100-arc}
            strokeLinecap="round" className={i ? styles.gold : styles.arc}/>)}
      </g>
    </svg>
    <strong aria-hidden="true">{shown}</strong>
    <small aria-hidden="true">von 100</small>
  </div>;
}
