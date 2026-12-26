"use client";

import { useEffect, useState } from "react";

const MODULES = [
  ["billing", "Billing"],
  ["restaurant", "Restaurant POS"],
  ["hotel", "Hotel"],
  ["retail", "Retail"],
  ["crm", "CRM"],
  ["erp", "ERP"]
] as const;

type Access = { enabled: boolean; access_mode: string; monthly_session_limit: number; max_session_seconds: number; allowed_modules: string[] };
export default function VoiceSettingsPage() {
  const [access, setAccess] = useState<Access>({ enabled:false, access_mode:"disabled", monthly_session_limit:0, max_session_seconds:300, allowed_modules:["billing"] });
  const [paidEntitled, setPaidEntitled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [usage, setUsage] = useState<{sessions:number;recorded_seconds:number;failed_sessions:number;completed_sessions:number}|null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/voice/usage", { credentials:"same-origin", cache:"no-store" }).then(async r => { const d=await r.json(); if(active && r.ok) setUsage(d.usage); }).catch(()=>{});
    fetch("/api/voice/access", { credentials:"same-origin", cache:"no-store" }).then(async r => {
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not load Voice AI settings.");
      if (active) { setAccess({ enabled:data.access.enabled, access_mode:data.access.access_mode, monthly_session_limit:Number(data.access.monthly_session_limit), max_session_seconds:Number(data.access.max_session_seconds), allowed_modules:data.access.allowed_modules || ["billing"] }); setPaidEntitled(data.paidEntitled === true); }
    }).catch(e => { if(active) setMessage(e.message); }).finally(() => { if(active) setBusy(false); });
    return () => { active = false; };
  }, []);
  const update = <K extends keyof Access>(key:K, value:Access[K]) => setAccess(old => ({...old,[key]:value}));
  const save = async () => {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/voice/access", { method:"PATCH", credentials:"same-origin", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ enabled:access.enabled, accessMode:access.access_mode, monthlySessionLimit:access.monthly_session_limit, maxSessionSeconds:access.max_session_seconds, allowedModules:access.allowed_modules }) });
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || "Settings could not be saved.");
      setMessage("Voice AI settings saved.");
    } catch(e) { setMessage(e instanceof Error ? e.message : "Settings could not be saved."); }
    finally { setSaving(false); }
  };
  if (busy) return <main className="shell"><p>Loading Voice AI settings…</p></main>;
  return <main className="shell">
    <a href="/voice">← Back to Live Voice</a>
    <section className="card stack" style={{marginTop:16}}>
      <div><h1>Live Voice AI Settings</h1><p className="muted">Owner/Admin only. Module access is enforced by the server, not just hidden in the interface.</p></div>
      {usage && <div className="overview-strip"><div><span>Sessions this month</span><strong>{usage.sessions}</strong></div><div><span>Completed</span><strong>{usage.completed_sessions}</strong></div><div><span>Recorded time</span><strong>{Math.round(usage.recorded_seconds/60)} min</strong></div></div>}
      <p className="muted small">Billing is the only module with working Voice ERP tools in this release. Hotel, Restaurant, Retail, CRM and general ERP modules must remain disabled until their specific actions pass end-to-end tests.</p>
      <label className="consent-option"><input type="checkbox" checked={access.enabled} onChange={e=>update("enabled",e.target.checked)}/> Enable Live Voice AI for this business</label>
      <label>Access type<select className="field" value={access.access_mode} onChange={e=>update("access_mode",e.target.value)} disabled={!access.enabled}><option value="demo">Demo (isolated test tenants only)</option><option value="paid">Paid subscription</option></select></label>
      <p className="muted small">{paidEntitled ? "Active paid Voice AI entitlement detected." : "No active paid Voice AI entitlement detected. Paid mode cannot be enabled until Platform Admin assigns it."}</p>
      <fieldset className="stack" style={{border:"1px solid var(--border)",borderRadius:10,padding:14}}>
        <legend>Enable Voice AI by module</legend>
        {MODULES.map(([key,label])=><label className="consent-option" key={key}><input type="checkbox" checked={access.allowed_modules.includes(key)} disabled={key !== "billing"} onChange={e=>update("allowed_modules",e.target.checked?[...access.allowed_modules,key]:access.allowed_modules.filter(x=>x!==key))}/>{label}</label>)}
      </fieldset>
      <label>Monthly session limit<input className="field" type="number" min="1" max="100000" value={access.monthly_session_limit} onChange={e=>update("monthly_session_limit",Number(e.target.value))}/></label>
      <label>Maximum session duration (seconds)<input className="field" type="number" min="30" max="3600" value={access.max_session_seconds} onChange={e=>update("max_session_seconds",Number(e.target.value))}/></label>
      {message && <p role="status" aria-live="polite">{message}</p>}
      <button className="action full" type="button" disabled={saving || access.allowed_modules.length===0} onClick={save}>{saving?"Saving…":"Save Voice AI Settings"}</button>
    </section>
  </main>;
}
