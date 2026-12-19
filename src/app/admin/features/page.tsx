"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Feature = { key: string; label: string; description: string; enabled: boolean; updatedAt: string | null };
type AuditEvent = { id: string; featureKey: string; oldEnabled: boolean; newEnabled: boolean; createdAt: string; changedBy: string };
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
export default function FeatureControlsPage() {
  const [features, setFeatures] = useState<Feature[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const me = await api<{user:{role:string}|null}>("/api/auth/me");
      if (!me.user || !["owner", "admin"].includes(me.user.role)) { setAuthorized(false); setError("Only Owner/Admin can access feature controls."); return; }
      setAuthorized(true);
      const [data, history] = await Promise.all([
        api<{features:Feature[]}>("/api/admin/features"),
        api<{events:AuditEvent[]}>("/api/admin/features/audit")
      ]);
      setFeatures(data.features);
      setAudit(history.events);
    }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load module settings."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function toggle(feature: Feature) {
    setBusy(feature.key); setError(""); setNotice("");
    try {
      const result = await api<{success:boolean;enabled:boolean}>("/api/admin/features", { method: "PATCH", body: JSON.stringify({ featureKey: feature.key, enabled: !feature.enabled }) });
      setFeatures(current => current.map(item => item.key === feature.key ? { ...item, enabled: result.enabled } : item));
      setNotice(feature.label + " turned " + (result.enabled ? "ON." : "OFF.") + " Existing data has been preserved.");
      const history = await api<{events:AuditEvent[]}>("/api/admin/features/audit");
      setAudit(history.events);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update module."); }
    finally { setBusy(""); }
  }
  return <main className="shell">
    <header className="top"><div><div className="brand">Siva Billing ERP</div><div className="muted">Admin module controls</div></div><Link href="/">Back to ERP</Link></header>
    <section className="card" style={{marginTop:18}}>
      <h1>Feature ON / OFF Controls</h1>
      <p className="muted">Owner and Admin can enable or disable optional modules. Turning a module OFF blocks its page operations and API access. Existing records are not deleted.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="success" role="status">{notice}</div>}
      {loading ? <p className="muted">Loading module settings…</p> : !authorized ? <p className="muted">Feature controls are restricted to Owner/Admin accounts.</p> : <div className="stack">
        {features.map(feature => <article key={feature.key} className="card" style={{padding:16}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap"}}>
            <div style={{flex:"1 1 220px"}}><strong>{feature.label}</strong><p className="muted small" style={{marginBottom:0}}>{feature.description}</p></div>
            <button type="button" className={feature.enabled ? "action" : "secondary"} disabled={busy!==""} aria-pressed={feature.enabled} onClick={()=>void toggle(feature)} style={{minWidth:104,background:feature.enabled ? "#8b3028" : "#ffffff",color:feature.enabled ? "#ffffff" : "#242424",border:feature.enabled ? "1px solid #8b3028" : "1px solid #c9c9c5",fontWeight:700}}>
              {busy===feature.key ? "Saving…" : feature.enabled ? "ON · Turn OFF" : "OFF · Turn ON"}
            </button>
          </div>
        </article>)}
      </div>}
      <section className="card" style={{padding:16,marginTop:18}}>
        <h2>Protected core features</h2>
        <p className="muted small">Billing, Products/Inventory, Login, MFA, Security Center and Audit Logs cannot be switched OFF here. This prevents accidental lockout or loss of essential business operations.</p>
      </section>
      {authorized && <section className="card" style={{padding:16,marginTop:18}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <h2 style={{margin:0}}>Feature change history</h2>
          <button type="button" className="secondary" onClick={()=>void refresh()} disabled={loading || busy!==""}>Refresh history</button>
        </div>
        <p className="muted small">Latest 100 changes for this business account.</p>
        {audit.length === 0 ? <p className="muted small">No feature changes recorded yet.</p> : <div style={{overflowX:"auto"}}>
          <table><thead><tr><th>Module</th><th>Change</th><th>Changed by</th><th>Date &amp; time</th></tr></thead>
            <tbody>{audit.map(event=><tr key={event.id}><td>{event.featureKey}</td><td>{event.oldEnabled ? "ON" : "OFF"} → {event.newEnabled ? "ON" : "OFF"}</td><td>{event.changedBy}</td><td>{new Date(event.createdAt).toLocaleString()}</td></tr>)}</tbody>
          </table>
        </div>}
      </section>}
    </section>
  </main>;
}
