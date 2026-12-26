"use client";

import { Pending, ActionLabel } from "@/components/ui/Pending";
import { useCallback, useEffect, useRef, useState } from "react";
import { useUserStudyContext } from "./study/UserStudyProvider";
import { AtlasDropdown } from "./ui/AtlasDropdown";
import {
  altfragenPasswordConfigured, ALTFRAGEN_ACCESS_CHANGED_EVENT, loadOwnAltfragenRequest,
  submitAltfragenAccessRequest, verifyAltfragenPassword, type AltfragenAccessRequest
} from "@/lib/altfragenAccess";
import { cloudSyncAvailable, getCurrentProfile, type CloudProfile } from "@/lib/cloudProgress";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession } from "@/lib/supabaseClient";
import styles from "./AccessRequest.module.css";

type Props={onUnlocked:()=>void;approvalOnly?:boolean;embedded?:boolean;initialRequest?:AltfragenAccessRequest|null};

export function AltfragenAccessPanel({onUnlocked,approvalOnly,embedded,initialRequest}:Props) {
  const {profile:account}=useUserStudyContext();
  const initial=useRef(initialRequest);
  const [profile,setProfile]=useState<CloudProfile|null>(null);
  const [request,setRequest]=useState<AltfragenAccessRequest|null>(null);
  const [displayName,setDisplayName]=useState("");
  const [studyYear,setStudyYear]=useState(1);
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [check,setCheck]=useState<"loading"|"failed"|"ready">("loading");
  const version=useRef({id:0}).current;
  const hasPassword=!approvalOnly&&altfragenPasswordConfigured();
  const Heading=embedded?"h2":"h1";

  const refresh=useCallback(async()=>{
    const serial=++version.id;
    const owner=getStoredSession()?.user.id;
    setCheck("loading");
    setRequest(null);
    setError("");
    setProfile(null);
    setPassword("");
    try {
      const current=owner && account?.id===owner ? account : owner ? await getCurrentProfile() : null;
      if(owner && current?.id!==owner)throw Error();
      const preview=initial.current;
      initial.current=undefined;
      const own=current && preview!==undefined && (!preview || preview.userId===owner) ? preview :
        current ? await loadOwnAltfragenRequest(current) : null;
      if(version.id!==serial||owner!==getStoredSession()?.user.id)return;
      setProfile(current);
      setRequest(own);
      setDisplayName(own?.displayName||current?.display_name||"");
      setStudyYear(own?.studyYear||current?.study_year||1);
      setCheck("ready");
    } catch { if(version.id===serial)setCheck("failed"); }
  },[version,account]);
  useEffect(()=>{
    void refresh();
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT,refresh);
    window.addEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,refresh);
    return ()=>{
      version.id++;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT,refresh);
      window.removeEventListener(ALTFRAGEN_ACCESS_CHANGED_EVENT,refresh);
    };
  },[version,refresh]);

  async function sendRequest(){
    if(busy||!profile||profile.id!==getStoredSession()?.user.id)return;
    setBusy(true);
    setError("");
    try{
      const saved=await submitAltfragenAccessRequest({displayName,studyYear});
      if(saved.userId===getStoredSession()?.user.id)setRequest(saved);
    }catch(e){
      setError(e instanceof Error?e.message:"Die Anfrage konnte nicht gesendet werden. Prüfe die Verbindung.");
    }finally{setBusy(false)}
  }

  return <section className={styles.panel}>
    <Heading>{approvalOnly?"Altfragen freischalten":"Persönliche Freigabe"}</Heading>
    <p>{approvalOnly?"ATLAS+ ist aktiv. Für Altfragen brauchst du zusätzlich die persönliche Freigabe.":
      hasPassword?"Du kannst eine Freigabe anfragen oder dein Altfragen-Passwort verwenden.":
      "Für Altfragen muss dein Konto freigegeben werden."}</p>
    {check==="loading"? <Pending shape="list" layout="compact" label="Freigabe prüfen"/> :
      check==="failed"? <div role="alert"><p>Der Status ist gerade nicht abrufbar. Prüfe die Verbindung.</p>
        <button type="button" className="learn-link" onClick={refresh}>Erneut versuchen</button></div> :
      !cloudSyncAvailable()? <p>Freigabeanfragen sind zurzeit nicht verfügbar.</p> :
      !profile ? <p>Melde dich an, um eine Freigabe anzufragen.</p> :
      request?.status==="approved" ? <div>
        <p role="status">Dein Konto ist freigegeben.</p>
        <button type="button" className="btn-primary" onClick={onUnlocked}>Zugang aktualisieren</button>
      </div> : request?.status==="pending" ? <div>
        <p role="status">Deine Anfrage ist eingegangen. Die Freigabe steht noch aus.</p>
        <button type="button" className="learn-link" onClick={refresh}>Status prüfen</button>
      </div> : <form onSubmit={event=>{event.preventDefault();void sendRequest()}}>
        {request?.status==="denied"&&<p role="status">Deine Anfrage wurde abgelehnt. Prüfe deinen Namen und dein Studienjahr, bevor du erneut anfragst.</p>}
        <label>Name<input className="input" required autoComplete="name" value={displayName} onChange={e=>setDisplayName(e.target.value)}/></label>
        <div>Studienjahr
          <AtlasDropdown ariaLabel={"Studienjahr auswählen, "+studyYear+". Jahr"} value={String(studyYear)}
            onChange={value=>setStudyYear(Number(value))}
            options={[1,2,3,4,5,6].map(year=>({value:String(year),label:year+". Studienjahr"}))}/>
        </div>
        <button aria-busy={busy} type="submit" className="btn-primary" disabled={busy||!displayName.trim()}>
          <ActionLabel busy={busy}>{request?.status==="denied"?"Erneut anfragen":"Freigabe anfragen"}</ActionLabel></button>
      </form>}
    {hasPassword&&<details><summary>Mit Altfragen-Passwort öffnen</summary>
      <form onSubmit={event=>{
        event.preventDefault();setError("");
        if(verifyAltfragenPassword(password))onUnlocked();
        else setError("Das Passwort stimmt nicht. Prüfe deine Eingabe.");
      }}>
        <label>Altfragen-Passwort<input className="input" type="password" autoComplete="off" value={password}
          onChange={e=>setPassword(e.target.value)}/></label>
        <button className="btn-secondary" type="submit" disabled={!password}>Passwort prüfen</button>
      </form>
    </details>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
