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
  return <main className="shell feature-controls-shell">
    <header className="top feature-controls-top"><div><div className="brand">Siva Billing ERP</div><div className="muted">Admin module controls</div></div><Link href="/">Back to ERP</Link></header>
    <section className="feature-page">
      <div className="feature-heading"><h1 className="feature-page-title">Modules</h1><p className="muted feature-page-intro">• ON/OFF controls · Existing data is preserved</p></div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="success" role="status">{notice}</div>}
      {loading ? <p className="muted">Loading module settings…</p> : !authorized ? <p className="muted">Feature controls are restricted to Owner/Admin accounts.</p> : <div className="stack feature-list">
        {features.map(feature => <article key={feature.key} className="feature-item">
          <div className="feature-item-row">
            <div className="feature-item-copy"><strong className="feature-item-name">{feature.label}</strong><p className="muted feature-item-description"><span aria-hidden="true">• </span>{feature.description}</p></div>
            <button type="button" className={`feature-toggle ${feature.enabled ? "feature-toggle-on" : "feature-toggle-off"}`} disabled={busy!==""} aria-pressed={feature.enabled} onClick={()=>void toggle(feature)} style={{background:feature.enabled ? "#8b3028" : "#ffffff",color:feature.enabled ? "#ffffff" : "#242424",border:feature.enabled ? "1px solid #8b3028" : "1px solid #c9c9c5",fontWeight:700}}>
              {busy===feature.key ? "Saving…" : feature.enabled ? "ON" : "OFF"}
            </button>
          </div>
        </article>)}
      </div>}
      <section className="feature-secondary-card">
        <h2 className="feature-section-title">Protected</h2>
        <ul className="feature-bullets"><li>Billing &amp; inventory</li><li>Login &amp; security</li><li>Audit logs</li></ul>
        <p className="muted small">These stay ON.</p>
      </section>
      {authorized && <section className="feature-history-card">
        <div className="feature-history-toolbar">
          <h2 className="feature-section-title">Change history</h2>
          <button type="button" className="secondary" onClick={()=>void refresh()} disabled={loading || busy!==""}>Refresh</button>
        </div>
        <p className="muted small">• Latest 100 changes</p>
        {audit.length === 0 ? <p className="muted small">No feature changes recorded yet.</p> : <div className="feature-history-scroll">
          <table className="feature-history-table"><thead><tr><th>Module</th><th>Change</th><th>Changed by</th><th>Date &amp; time</th></tr></thead>
            <tbody>{audit.map(event=><tr key={event.id}><td data-label="Module">{event.featureKey}</td><td data-label="Change">{event.oldEnabled ? "ON" : "OFF"} → {event.newEnabled ? "ON" : "OFF"}</td><td data-label="By">{event.changedBy}</td><td data-label="Date">{new Date(event.createdAt).toLocaleString()}</td></tr>)}</tbody>
          </table>
        </div>}
      </section>}
    </section>
    <style jsx global>{`
      .feature-controls-shell{max-width:980px;padding:18px 20px 32px}
      .feature-controls-top{padding:0 0 12px;border-bottom:1px solid var(--border)}
      .feature-controls-top a{color:var(--accent);font-size:14px;font-weight:700;text-decoration:none}
      .feature-page{margin-top:14px}
      .feature-heading{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
      .feature-page-title{font-size:23px;line-height:1.2;margin:0}
      .feature-page-intro{font-size:13px;margin:0}
      .feature-list{gap:0;border:1px solid var(--border);border-radius:12px;background:var(--surface);overflow:hidden}
      .feature-item{padding:12px 14px;border-bottom:1px solid var(--border)}
      .feature-item:last-child{border-bottom:0}
      .feature-item-row{display:flex;align-items:center;justify-content:space-between;gap:14px}
      .feature-item-copy{min-width:0;flex:1}
      .feature-item-name{display:block;font-size:15px;line-height:1.3;font-weight:700}
      .feature-item-description{font-size:12px;line-height:1.4;margin:3px 0 0}
      .feature-toggle{flex:0 0 64px;min-width:64px;height:38px;border-radius:8px;cursor:pointer;font-size:13px;letter-spacing:.02em}
      .feature-toggle:disabled{opacity:.65;cursor:wait}
      .feature-secondary-card,.feature-history-card{margin-top:14px;padding:13px 14px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
      .feature-section-title{font-size:15px;line-height:1.3;margin:0 0 8px}
      .feature-bullets{display:flex;flex-wrap:wrap;gap:5px 22px;margin:0;padding-left:18px;font-size:13px}
      .feature-secondary-card>.small{margin:7px 0 0}
      .feature-history-toolbar{display:flex;justify-content:space-between;align-items:center;gap:10px}
      .feature-history-toolbar .feature-section-title{margin:0}
      .feature-history-toolbar .secondary{padding:7px 10px;font-size:12px;min-height:34px}
      .feature-history-card>.small{margin:8px 0}
      .feature-history-scroll{width:100%;overflow-x:auto}
      .feature-history-table{width:100%;border-collapse:collapse;font-size:12px}
      .feature-history-table th,.feature-history-table td{padding:9px 8px;text-align:left;border-bottom:1px solid var(--border)}
      .feature-history-table th{font-size:11px;white-space:nowrap}
      @media(max-width:600px){
        .feature-controls-shell{padding:10px 11px 24px}
        .feature-controls-top{gap:8px;padding-bottom:9px}
        .feature-controls-top .brand{font-size:17px;letter-spacing:-.2px}
        .feature-controls-top .muted{font-size:11px}
        .feature-controls-top a{font-size:12px}
        .feature-page{margin-top:10px}
        .feature-heading{display:block;margin-bottom:9px}
        .feature-page-title{font-size:19px}
        .feature-page-intro{font-size:11px;margin-top:3px}
        .feature-list{border-radius:10px}
        .feature-item{padding:10px 10px}
        .feature-item-row{gap:8px}
        .feature-item-name{font-size:13px}
        .feature-item-description{font-size:11px;line-height:1.35;margin-top:2px}
        .feature-toggle{flex-basis:56px;min-width:56px;height:36px;font-size:12px;border-radius:7px}
        .feature-secondary-card,.feature-history-card{margin-top:10px;padding:10px;border-radius:10px}
        .feature-section-title{font-size:13px;margin-bottom:6px}
        .feature-bullets{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;font-size:11px;padding-left:16px}
        .feature-secondary-card>.small,.feature-history-card>.small{font-size:10px}
        .feature-history-table,.feature-history-table tbody{display:block;width:100%}
        .feature-history-table thead{display:none}
        .feature-history-table tr{display:grid;grid-template-columns:1fr 1fr;gap:5px 10px;padding:8px 0;border-bottom:1px solid var(--border)}
        .feature-history-table td{display:flex;flex-direction:column;gap:2px;padding:0;border:0;min-width:0;overflow-wrap:anywhere;font-size:11px}
        .feature-history-table td::before{content:attr(data-label);font-size:9px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
        .feature-history-table td:last-child{grid-column:1/-1}
        .feature-history-toolbar .secondary{font-size:11px;min-height:32px;padding:6px 9px}
        .feature-controls-shell .alert,.feature-controls-shell .success{padding:9px 10px;font-size:12px}
      }
      @media(max-width:360px){
        .feature-item{padding:9px 8px}
        .feature-item-name{font-size:12px}
        .feature-item-description{font-size:10px}
        .feature-toggle{flex-basis:52px;min-width:52px}
        .feature-bullets{grid-template-columns:1fr}
      }
    `}</style>
  </main>;
}
