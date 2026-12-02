"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Feature = { key: string; label: string; description: string; enabled: boolean; updatedAt: string | null };
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
export default function FeatureControlsPage() {
  const [features, setFeatures] = useState<Feature[]>([]);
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
      const data = await api<{features:Feature[]}>("/api/admin/features"); setFeatures(data.features);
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
            <button type="button" className={feature.enabled ? "action" : "secondary"} disabled={busy!==""} aria-pressed={feature.enabled} onClick={()=>void toggle(feature)} style={{minWidth:104}}>
              {busy===feature.key ? "Saving…" : feature.enabled ? "ON · Turn OFF" : "OFF · Turn ON"}
            </button>
          </div>
        </article>)}
      </div>}
      <section className="card" style={{padding:16,marginTop:18}}>
        <h2>Protected core features</h2>
        <p className="muted small">Billing, Products/Inventory, Login, MFA, Security Center and Audit Logs cannot be switched OFF here. This prevents accidental lockout or loss of essential business operations.</p>
      </section>
    </section>
  </main>;
}
