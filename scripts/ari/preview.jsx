import { createRoot } from "react-dom/client";
import { useLayoutEffect, useState } from "react";
import { AriSurface, CompanionProvider } from "../../components/companion/CompanionProvider";
import { timing } from "../../components/companion/motion";
import landscape from "./landscape.svg";
import { CompanionSettings } from "../../components/SettingsPageClient";
import { DashboardClient } from "../../components/DashboardClient";
import { BrandContext } from "../../components/BrandContext";
import { MainNav } from "../../components/MainNav";
import { MobileNav } from "../../components/MobileNav";
import { QuizEngine } from "../../components/QuizEngine";
import { defaultStudySettings, settingsForSemester } from "../../lib/studyProgram";
import styles from "../../components/SettingsPageClient.module.css";

// All session and progress data stays in the offline fixture.
const id="ari-local";
const settings=settingsForSemester(defaultStudySettings(), "hs", "year2");
const questions=Array.from({length:20},(_,i)=>{
  const n=i+2, k=i%5===1;
  const options=(k?[2*n,n,n+1,4*n]:[2*n,n+1,3*n,n-1]).map((v,j)=>({
    id:"ABCD"[j],text:String(v),correct:k ? v%n===0 : v===2*n
  }));
  return {id:"local"+i,type:k?"KPRIM":"A",difficulty:1,shuffleOptions:false,learningObjectiveId:"numbers",
    stem:k?"Welche Zahlen sind durch "+n+" teilbar?":"Wie viel ist das Doppelte von "+n+"?",
    options,explanation: k ? "Ein Vielfaches ist ohne Rest durch "+n+" teilbar." : n+" + "+n+" = "+2*n+".",
    tags:[],trap:"",sourceReliability:"high"};
});
const assessment={id:"ari-offline",title:"Zahlen und Vielfache",block:"j2-block1",lectureCode:"KV 01",questions,
  quiz:{order:"Reihenfolge",feedback:"Sofort",mode:"training",limit:20,shuffle:false},
  learningObjectives:[{id:"numbers",text:"Vielfache erkennen"}]};
const list=[{...assessment,questionCount:20,questionIds:questions.map(q=>q.id)}];
let preference;
const demo=window.demo={path:"/",session:{user:{id}},study:{profile:{id,display_name:"Alex"},authenticated:true,hydrated:true,
  settings,contentSettings:settings},learning:{assessments:list,allAssessments:list,progress:{},loading:false,owner:id,totalQuestions:20,
  seenCount:0,wrongCount:0,markedCount:0},save(owner,on){ preference=on; demo.study.ariChoice={version:1,ariEnabled:on}; }};
const local=new Map();
const anchorKey="atlas:ari:v1:"+id+":anchor";
let dashboardAnchor;
const memory={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v)),removeItem:k=>local.delete(k),clear:()=>local.clear()};
for(const name of ["localStorage","sessionStorage"]) Object.defineProperty(window,name,{value:memory,configurable:true});
const preview={maxStrides:7,first:[1600,2200],next:[3600,6200],nap:[28000,39000],snooze:[5300,7900],order:timing.order};
const tourTiming={...preview,maxStrides:6,first:[1500,1500],next:[12000,12000],nap:[8300,8300]};
const skyTiming={...preview,first:[380,380],next:[1300,2100],nap:[22000,25000],order:["balloon","jump","walk","walk","balloon","jump"]};
Object.assign(timing,preview);
const paths=["Übersicht","Training","Prüfung","Mein Profil"];
function Preview(){
  const [page,setPage]=useState(window.ariTestPage ?? 0),[pink,setPink]=useState(true),[reset,refresh]=useState(0);
  const [note,setNote]=useState("");
  const quiz=page===1||page===2;
  const sky=page===4;
  const path=demo.path=quiz?"/quiz/ari":page===3?"/settings":"/";
  function go(p){
    setNote("");setPage(p);refresh(n=>n+1);window.scrollTo(0,0);
  }
  function select(p){
    Object.assign(timing,p===4?skyTiming:preview);
    if(p===4){
      if(!sky)dashboardAnchor=memory.getItem(anchorKey);
      memory.removeItem(anchorKey);
    }else if(sky){
      if(dashboardAnchor)memory.setItem(anchorKey,dashboardAnchor);
      else memory.removeItem(anchorKey);
    }
    play(0);go(p);
  }
  demo.go=p=>go(p==="/"?0:1);
  demo.redraw=()=>refresh(n=>n+1);
  useLayoutEffect(()=>{document.documentElement.dataset.atlasAccent=pink?"pink":"";},[pink]);
  const nav={pathname:path,isAltfragenContext:false};
  const [run,play]=useState(0);
  useLayoutEffect(()=>{
    if(!run)return;
    let stop=false;
    const pause=ms=>new Promise(r=>setTimeout(r,ms)), el=s=>document.querySelector(s), click=s=>el(s)?.click();
    function tap(){
      const btn=el(".ari-companion button");
      if(!btn)return;
      btn.setPointerCapture=()=>{};
      for(const type of ["pointerdown","pointerup"])
        btn.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,isPrimary:true,pointerId:58}));
      delete btn.setPointerCapture;
    }
    async function tour(){
      if(preference===false){go(3);await pause(450);if(stop)return;click(".companion-settings button");go(0);}
      await pause(550);if(stop)return;
      setNote("ARI schaut sich um und läuft los.");
      await pause(6400);if(stop)return;
      setNote("Nach einer Pause legt sich ARI hin.");
      await pause(5700);if(stop)return;
      setNote("Antippen weckt ihn auf.");tap();
      await pause(1100);if(stop)return;
      el('[aria-label="Streicheln"]')?.dispatchEvent(new MouseEvent("click",{bubbles:true,detail:1}));setNote("Streicheln");
      await pause(1450);if(stop)return;
      const btn=el(".ari-companion button");
      if(btn){
        const r=btn.getBoundingClientRect();
        const x=r.left+r.width/2, y=r.top+r.height/2;
        setNote("Ziehen und am nächsten freien Platz absetzen.");
        const pointer=(type,t)=>btn.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,isPrimary:true,
          pointerId:57,clientX:x+(innerWidth*.66-x)*t,clientY:y+(innerHeight*.81-y)*t}));
        // Synthetic pointers cannot acquire native capture. Only the offline tour stubs it.
        btn.setPointerCapture=()=>{};
        pointer("pointerdown",0);
        for(let i=1;i<=50;i++){await pause(17);if(stop){delete btn.setPointerCapture;return}pointer("pointermove",i/50);}
        pointer("pointerup",1); delete btn.setPointerCapture;
      }
      await pause(1300);if(stop)return;
      go(1);
      for(let i=0;i<3;i++){
        await pause(680);if(stop)return;
        if(i===1) { for(const group of document.querySelectorAll(".kprim-toggle-group")) { group.querySelector("button").click(); await pause(45);if(stop)return; } }
        else click(i===0?".question-option":".learn-choice:nth-child(2) .question-option");
        await pause(470);if(stop)return;
        click(".quiz-action-buttons .btn-primary");setNote(["Richtig","Teilweise richtig","Eine ruhige Ermutigung"][i]);
        await pause(1670);if(stop)return;
        if(i!==2)click(".quiz-action-buttons .btn-primary");
      }
      go(0);await pause(590);if(stop)return;
      tap();setNote("Ausblenden");
      await pause(850);if(stop)return;click('[aria-label="Ausblenden"]');
      await pause(720);if(stop)return;go(3);
      await pause(900);if(stop)return;
      setNote("Mein Profil → Lernbegleiter → ARI anzeigen");click(".companion-settings button");
      await pause(2400);if(stop)return;
      setNote("");play(0);
    }
    tour();return ()=>{stop=true;};
  },[run]);
  return <BrandContext.Provider value={{variant:pink?"heart":"standard",plan:{mode:"off"}}}>
    <CompanionProvider key={run?"tour":sky?"sky"+reset:"manual"}>
      <div id="demo" data-ari-protect>
        <b>ATLAS · ARI</b>
        <button onClick={()=>{setNote("");Object.assign(timing,run?preview:tourTiming);if(!run) {memory.clear();go(0);}play(v=>v?0:1)}}>{run?"Stopp":"Ablauf zeigen"}</button>
        <button aria-pressed={sky} onClick={()=>select(4)}>Ballonflug</button>
        {paths.map((title,i)=><button key={title} aria-pressed={page===i} onClick={()=>select(i)}>{title}</button>)}
        <button onClick={()=>setPink(!pink)}>{pink?"Blau":"Pink"}</button>
      </div>
      {!quiz&&!sky&&<><MainNav {...nav}/><MobileNav {...nav}/></>}
      <AriSurface path={path} member={demo.member===undefined?{ari:{defaultOn:true,owner:id},role:"student"}:demo.member} waiting={false}>
        {sky?<main className="flight-world" aria-label="Ballonflug" style={{backgroundImage:'url("'+landscape+'")'}}>
          <div data-ari-protect/><div data-ari-protect/>
          {preference===false&&<button onClick={()=>select(3)}>ARI im Profil einblenden</button>}
        </main>:quiz?<QuizEngine key={page+"-"+reset} assessment={assessment} quick="single" selectedIds={list[0].questionIds} initialMode={page===2?"exam":"training"}/>:
          page===3?<main id="top" className="shell settings-page-shell"><div className={styles.page}>
            <h1>Mein Profil</h1><CompanionSettings/><span className="demo-note">Lokale Vorschau · Alle Änderungen bleiben in dieser Ansicht.</span>
          </div></main>:<DashboardClient/>}
        <div className="demo-instructions" data-ari-protect>{note}</div>
      </AriSurface>
    </CompanionProvider>
  </BrandContext.Provider>;
}
createRoot(document.getElementById("root")).render(<Preview/>);
