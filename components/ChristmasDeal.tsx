"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Gift, Snowflake, X } from "lucide-react";
import { offer, remaining, SALE_CAPACITY, SALE_START, SALE_END, type DealStatus } from "@/lib/christmasOffer";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import { channelName, dealRequest, notifyPurchase, watchPurchase } from "@/lib/christmasClient";
import { CONTACT_EMAIL, PROVIDER } from "@/lib/legal";
import { greetingVisit } from "./study/ChristmasGreeting";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { AtlasDialog } from "./ui/AtlasDialog";
import { ActionLabel } from "./ui/Pending";
import { BrandContext } from "./BrandContext";
import { AtlasPlusMark } from "./AtlasPlusMark";
import styles from "./ChristmasDeal.module.css";

const label = "Dein Weihnachtsdeal für ATLAS+";
const occupied = () => !!document.querySelector('dialog[open], [aria-modal="true"], [role="dialog"]:not(dialog)');
const displayed = new Map<string,number>();
function recentlyShown(account:string) {
  return Date.now()-Math.max(greetingVisit.get(account) || 0,displayed.get(account) || 0)<30*60000;
}

export function ChristmasDeal({ mobile, ready }: { mobile:boolean; ready:boolean }) {
  const study = useUserStudyContext();
  const { introActive, plan } = useContext(BrandContext);
  const pathname = usePathname();
  const p = study.profile;
  if (pathname!=="/" || !ready || !study.hydrated || !study.authenticated || introActive
      || plan.mode==="loading" || plan.mode==="error" || !p || p.role!=="student"
      || p.close_circle!==false || p.atlas_plus_free!==false || (p.study_year!==1 && p.study_year!==2)
      || study.settings.studyYear!=="year"+p.study_year || getStoredSession()?.user.id!==p.id
      || study.onboardingOpen || study.profileEditorOpen || study.semesterPromptOpen
      || study.releaseUser || study.firstYearRevisionUser || study.semesterAnnouncement) return null;
  return <Campaign key={p.id} account={p.id} mobile={mobile}/>;
}

function Campaign({account,mobile}:{account:string;mobile:boolean}) {
  const [status,setStatus] = useState<DealStatus>();
  const [shown,setShown] = useState<string>(); // lease UUID or manual
  const [now,setNow] = useState(0);
  const attempted = useRef(false);
  const interrupted = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const generation = useRef(0);

  useEffect(()=>{
    if (occupied()) interrupted.current=true;
    const block=()=>{interrupted.current=true;};
    document.addEventListener("close",block,true);
    let active=true, notified=false, poll=0, cutoff=0, tick=0;
    const hide=()=>{setStatus(undefined);setShown(undefined);};
    async function refresh() {
      const current=++generation.current;
      window.clearTimeout(poll);
      if (getStoredSession()?.user.id!==account) { hide(); return; }
      if (document.hidden) return;
      let delay=30000;
      try {
        const next=await dealRequest(account);
        if (!active || generation.current!==current) return;
        window.clearTimeout(cutoff);
        window.clearInterval(tick);
        if (!next.available || next.now>=SALE_END) {
          hide();
          if (next.receipt==="paid") { if (!notified) notifyPurchase(account); notified=true; return; }
          if (next.now>=SALE_END || next.receipt==="refunded" || (next.closed && next.now>=SALE_START)) return;
          if (next.now<SALE_START) delay=Math.min(SALE_START-next.now,2147483647);
          if (next.receipt==="processing") delay=5000;
        } else {
          const received=Date.now();
          setStatus(next);setNow(next.now);
          tick=window.setInterval(()=>setNow(next.now+Date.now()-received),15000);
          cutoff=window.setTimeout(hide,SALE_END-next.now);
          delay=20000;
        }
      } catch {
        if (!active || generation.current!==current) return;
        hide();
      }
      poll=window.setTimeout(refresh,delay);
    }
    function changed(){ hide();void refresh(); }
    function purchase(){ notified=true;changed(); }
    // The first pageshow can arrive long after refresh() if an asset is slow.
    // Only a page restored from the browser cache needs another status check.
    function restored(event:PageTransitionEvent){ if (event.persisted) void refresh(); }
    function storage(e:StorageEvent) {
      if (e.key===channelName(account)) purchase();
      else if (getStoredSession()?.user.id!==account) changed();
    }
    let channel:BroadcastChannel | undefined;
    try { channel=new BroadcastChannel(channelName(account));channel.onmessage=purchase; } catch {}
    void refresh();
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pageshow",restored);
    window.addEventListener("focus",refresh);
    window.addEventListener("storage",storage);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,changed);
    return ()=>{
      active=false;channel?.close();document.removeEventListener("close",block,true);
      window.clearTimeout(poll);window.clearTimeout(cutoff);window.clearInterval(tick);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("pageshow",restored);
      window.removeEventListener("focus",refresh);
      window.removeEventListener("storage",storage);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,changed);
    };
  },[account]);

  const available = status?.available, test=status?.test;
  useEffect(()=>{
    if (!available) return;
    return watchPurchase(account,!test,()=>{generation.current++;setShown(undefined);setStatus(undefined);notifyPurchase(account);});
  },[account,available,test]);

  const automatic = status?.automatic;
  useEffect(()=>{
    // A visit that already had a welcome/Christmas dialog stays quiet.
    if (!automatic || attempted.current || recentlyShown(account)) return;
    let live=true, busy=false;
    const suitable=()=>!interrupted.current && !document.hidden && document.readyState==="complete" && !occupied()
      && !!trigger.current?.getClientRects().length && getStoredSession()?.user.id===account;
    async function tryOpen() {
      if (!live || busy || attempted.current || recentlyShown(account) || !suitable()) return;
      busy=true;
      const start=performance.now();
      try {
        const {lease}=await dealRequest<{lease:string|null}>(account,{action:"claim"});
        if (!lease) {attempted.current=true;return;}
        if (!live || attempted.current || !suitable() || performance.now()-start>15000) {
          void dealRequest(account,{action:"yield",lease}).catch(()=>{});
          return;
        }
        attempted.current=true;
        setShown(lease);
      } catch { /* No confirmed lease, no automatic popup. */ }
      finally { busy=false; }
    }
    const timer=window.setTimeout(tryOpen,1400);
    document.addEventListener("visibilitychange",tryOpen);
    window.addEventListener("load",tryOpen);
    return ()=>{
      live=false;window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",tryOpen);
      window.removeEventListener("load",tryOpen);
    };
  },[account,automatic]);

  useEffect(()=>{
    if (!shown || shown==="manual") return;
    let frame=0;
    // Wait for a painted foreground frame, not merely a mounted React tree.
    const start=performance.now();
    const visible=()=>{
      const node=title.current, dialog=node?.closest("dialog");
      if (document.hidden || !dialog?.open || !node || !node.getClientRects().length
          || performance.now()-start>10000 || getStoredSession()?.user.id!==account) {
        void dealRequest(account,{action:"yield",lease:shown}).catch(()=>{});
        setShown(undefined);return;
      }
      const rect=node.getBoundingClientRect();
      if (!dialog.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))) {
        frame=requestAnimationFrame(visible);return;
      }
      displayed.set(account,Date.now());
      const confirm=()=>dealRequest<{ok:boolean}>(account,{action:"seen",lease:shown});
      void confirm().catch(confirm).then(({ok})=>{if (!ok) setShown(undefined);}).catch(()=>{});
    };
    frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(visible);});
    return ()=>cancelAnimationFrame(frame);
  },[shown,account]);

  if (!status?.available || now>=SALE_END) return null;
  return <>
    <button className={styles.chip} type="button" ref={trigger} aria-haspopup="dialog"
      aria-label={`ATLAS+ für CHF 4.– · ${remaining(now,false)}`}
      onClick={()=>{if (!occupied()) {attempted.current=true;setShown("manual");}}}>
      <Gift size={16} aria-hidden/><AtlasPlusMark/><strong>CHF 4.–</strong>
      <span className={styles.time}>{remaining(now,mobile)}</span>
    </button>
    {shown && <AtlasDialog className={styles.card} label={label} onDismiss={()=>setShown(undefined)}>
      {dismiss=><DealContent account={account} status={status} close={dismiss} heading={title}/>}
    </AtlasDialog>}
  </>;
}

function DealContent({account,status,close,heading}:{account:string;status:DealStatus;close:()=>void;
  heading:React.RefObject<HTMLHeadingElement|null>}) {
  const [review,setReview]=useState(false);
  const [accepted,setAccepted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  async function go() {
    if (!accepted || busy) return;
    setBusy(true);setError("");
    try {
      const {url}=await dealRequest<{url:string}>(account,{
        action:"checkout",...offer,accepted,email:status.email,test:status.test
      });
      if (alive.current && getStoredSession()?.user.id===account && new URL(url).origin==="https://checkout.stripe.com") {
        window.location.assign(url);
      }
    } catch(e) {
      setBusy(false);setError(e instanceof Error?e.message:"Bitte versuche es erneut.");
    }
  }
  return <div className={styles.content}>
    <button className={styles.close} aria-label="Schliessen" type="button" onClick={close}><X size={19}/></button>
    {!review ? <>
      <div className={styles.winter} aria-hidden>
        <Snowflake size={18}/><Gift size={31} strokeWidth={1.7}/><Snowflake size={15}/>
      </div>
      <h2 ref={heading}>Dein Weihnachtsdeal für <AtlasPlusMark reveal/></h2>
      <p>Sichere dir ATLAS+ fürs Frühlingssemester 2027 für <strong>CHF 4.–</strong> statt <s>CHF 5.–</s>. Du bezahlst einmalig und sparst <strong>20 %</strong>.</p>
      <div className={styles.note}>Insgesamt {SALE_CAPACITY} Plätze · bis 31. Dezember · solange verfügbar</div>
      <button className="btn-primary" type="button" onClick={()=>setReview(true)}>ATLAS+ für CHF 4.– sichern</button>
      <small>Kein Abo · Keine automatische Verlängerung</small>
    </> : <>
      <h2 tabIndex={-1} autoFocus>Bestellung prüfen</h2>
      <p><strong>ATLAS+ · Frühlingssemester 2027</strong><br/>1. Februar bis 31. August 2027<br/>Einmalig CHF 4.– · Kein Abo</p>
      <div className={styles.review}>
        {status.test && <strong>Testmodus · Keine Abbuchung</strong>}
        <p>Unbegrenzte Übungen, Prüfungsmodus und gezielte Wiederholungen. Für Altfragen brauchst du eine separate Freigabe.</p>
        <p>Zugang und Beleg für <strong>{status.email}</strong></p>
        <p>{PROVIDER} · {status.address}<br/>{CONTACT_EMAIL}</p>
        <label><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>
          <span>Ich akzeptiere die <a href="/nutzungsbedingungen" target="_blank" rel="noreferrer">Nutzungsbedingungen</a> und habe die <a href="/datenschutz" target="_blank" rel="noreferrer">Datenschutzerklärung</a> gelesen.</span></label>
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="btn-primary" aria-busy={busy} disabled={!accepted || busy} onClick={go}>
        <ActionLabel busy={busy}>Weiter zu Stripe</ActionLabel> · CHF 4.–
      </button>
      <small>Du bestätigst die Zahlung erst bei Stripe.</small>
    </>}
  </div>;
}
