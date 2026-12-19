"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type Feature = { key: string; label: string; description: string; enabled: boolean; updatedAt: string | null };
type AuditEvent = { id: string; featureKey: string; oldEnabled: boolean; newEnabled: boolean; createdAt: string; changedBy: string };
const moduleCopy: Record<string, { title: string; detail: string; mark: string }> = {
  purchases: { title: "Purchases", detail: "Stock purchases and suppliers", mark: "P" },
  expenses: { title: "Expenses", detail: "Track business spending", mark: "₹" },
  reports: { title: "Reports", detail: "Sales and stock insights", mark: "R" },
  dues: { title: "Customer Dues", detail: "Balances and collections", mark: "₹" },
  staff: { title: "Staff", detail: "Team accounts and access", mark: "S" },
  restaurant: { title: "Restaurant POS", detail: "Restaurant billing tools", mark: "R" },
};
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
      const me = await api<{ user: { role: string } | null }>("/api/auth/me");
      if (!me.user || !["owner", "admin"].includes(me.user.role)) { setAuthorized(false); setError("Only Owner/Admin can access these settings."); return; }
      setAuthorized(true);
      const [data, history] = await Promise.all([
        api<{ features: Feature[] }>("/api/admin/features"),
        api<{ events: AuditEvent[] }>("/api/admin/features/audit")
      ]);
      setFeatures(data.features);
      setAudit(history.events);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load settings."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const visibleFeatures = useMemo(() => features.filter(f => f.key !== "restaurant"), [features]);
  const enabledCount = visibleFeatures.filter(f => f.enabled).length;
  async function toggle(feature: Feature) {
    setBusy(feature.key); setError(""); setNotice("");
    try {
      const result = await api<{ success: boolean; enabled: boolean }>("/api/admin/features", { method: "PATCH", body: JSON.stringify({ featureKey: feature.key, enabled: !feature.enabled }) });
      setFeatures(current => current.map(item => item.key === feature.key ? { ...item, enabled: result.enabled } : item));
      setNotice((moduleCopy[feature.key]?.title || feature.label) + " is now " + (result.enabled ? "ON." : "OFF."));
      const history = await api<{ events: AuditEvent[] }>("/api/admin/features/audit");
      setAudit(history.events);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save this setting."); }
    finally { setBusy(""); }
  }
  return <main className="shell module-settings">
    <header className="settings-top">
      <BackButton fallbackHref="/" />
      <ThemeToggle />
      <span className="top-caption">SIVA BILLING ERP</span>
      <span className="top-spacer" />
    </header>
    <section className="settings-content">
      <div className="settings-title-row">
        <div><p className="eyebrow">BUSINESS SETTINGS</p><h1>Modules</h1><p className="settings-subtitle">Choose what your business uses.</p></div>
        <div className="module-count"><strong>{enabledCount}</strong><span>of {visibleFeatures.length} ON</span></div>
      </div>
      {error && <div className="settings-alert" role="alert">{error}</div>}
      {notice && <div className="settings-notice" role="status">✓ {notice}</div>}
      {loading ? <div className="loading-line">Loading settings…</div> : !authorized ? <div className="loading-line">Sign in with an Owner or Admin account.</div> : <>
        <div className="module-panel">
          <div className="panel-heading"><h2>Your modules</h2><span>Tap to change</span></div>
          <div className="module-list">
            {visibleFeatures.map(feature => {
              const copy = moduleCopy[feature.key] || { title: feature.label, detail: feature.description, mark: "•" };
              return <div className="module-row" key={feature.key}>
                <div className="module-mark" aria-hidden="true">{copy.mark}</div>
                <div className="module-copy"><span className="module-name">{copy.title}</span><span className="module-detail">{copy.detail}</span></div>
                <button type="button" className={feature.enabled ? "state-button is-on" : "state-button is-off"} disabled={busy !== ""} aria-pressed={feature.enabled} onClick={() => void toggle(feature)}>
                  {busy === feature.key ? <span className="saving-dot">…</span> : feature.enabled ? "ON" : "OFF"}
                </button>
              </div>;
            })}
          </div>
        </div>
        <div className="protected-line"><span className="lock-mark">✓</span><div><strong>Core features stay ON</strong><p>Billing · Products · Login · Security · Audit history</p></div></div>
        <details className="history-panel">
          <summary><span>Change history</span><span className="history-count">{audit.length} recent</span></summary>
          {audit.length === 0 ? <p className="history-empty">No changes yet.</p> : <div className="history-list">
            {audit.map(event => <div className="history-row" key={event.id}>
              <div><strong>{moduleCopy[event.featureKey]?.title || event.featureKey}</strong><span>{new Date(event.createdAt).toLocaleString("en-IN")}</span></div>
              <span className={event.newEnabled ? "history-state history-on" : "history-state history-off"}>{event.oldEnabled ? "ON" : "OFF"} → {event.newEnabled ? "ON" : "OFF"}</span>
            </div>)}
          </div>}
        </details>
      </>}
      <p className="settings-footnote">Only Owner and Admin can change module settings.</p>
    </section>
    <style jsx global>{`
      .module-settings{max-width:760px;min-height:100vh;padding:0 22px 38px;background:var(--page)}
      .settings-top{height:58px;display:flex;align-items:center;gap:14px;border-bottom:1px solid var(--border)}
      .back-link{color:var(--ink);font-size:13px;font-weight:650;text-decoration:none}
      .top-caption{font-size:10px;font-weight:800;letter-spacing:.13em;color:var(--muted)}
      .top-spacer{flex:1}
      .settings-content{max-width:620px;margin:30px auto 0}
      .settings-title-row{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:22px}
      .eyebrow{font-size:10px;font-weight:800;letter-spacing:.13em;color:var(--accent);margin:0 0 7px}
      .settings-title-row h1{font-size:29px;line-height:1.1;letter-spacing:-.8px;margin:0;color:var(--ink)}
      .settings-subtitle{font-size:14px;color:var(--muted);margin:7px 0 0}
      .module-count{display:flex;align-items:baseline;gap:5px;padding:8px 11px;border:1px solid var(--border);border-radius:10px;background:var(--surface);white-space:nowrap}
      .module-count strong{font-size:19px;color:var(--ink)}.module-count span{font-size:11px;color:var(--muted)}
      .module-panel{border:1px solid var(--border);border-radius:15px;background:var(--surface);overflow:hidden;box-shadow:0 5px 18px rgba(22,30,34,.045)}
      .panel-heading{height:48px;padding:0 17px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border)}
      .panel-heading h2{font-size:13px;font-weight:750;margin:0;color:var(--ink)}
      .panel-heading span{font-size:11px;color:var(--muted)}
      .module-row{display:flex;align-items:center;gap:12px;min-height:70px;padding:10px 15px;border-bottom:1px solid var(--border)}
      .module-row:last-child{border-bottom:0}
      .module-mark{width:37px;height:37px;flex:0 0 37px;border-radius:11px;display:grid;place-items:center;background:#f1f0ed;color:#62574d;font-size:15px;font-weight:750}
      .module-copy{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
      .module-name{font-size:14px;font-weight:700;line-height:1.25;color:var(--ink)}
      .module-detail{font-size:11px;line-height:1.3;color:var(--muted)}
      .state-button{width:64px;height:36px;flex:0 0 64px;border-radius:9px;font-size:12px;font-weight:800;letter-spacing:.04em;cursor:pointer;transition:background .15s,transform .15s}
      .state-button:active{transform:scale(.96)}
      .state-button.is-on{background:#8b3028;color:#fff;border:1px solid #8b3028}
      .state-button.is-off{background:#fff;color:#262626;border:1px solid #c9c9c5}
      .state-button:disabled{opacity:.6;cursor:wait}
      .protected-line{display:flex;align-items:flex-start;gap:10px;padding:14px 3px;margin-top:12px}
      .lock-mark{display:grid;place-items:center;width:21px;height:21px;flex:0 0 21px;border-radius:50%;background:#e8f2eb;color:#286844;font-size:12px;font-weight:800}
      .protected-line strong{font-size:12px;color:var(--ink)}
      .protected-line p{font-size:11px;line-height:1.5;color:var(--muted);margin:3px 0 0}
      .history-panel{margin-top:5px;border:1px solid var(--border);border-radius:12px;background:var(--surface);overflow:hidden}
      .history-panel summary{min-height:48px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;list-style:none;font-size:13px;font-weight:700;color:var(--ink)}
      .history-panel summary::-webkit-details-marker{display:none}
      .history-panel summary:after{content:"＋";font-size:17px;color:var(--muted);margin-left:10px}
      .history-panel[open] summary:after{content:"−"}
      .history-count{margin-left:auto;margin-right:3px;font-size:10px;font-weight:500;color:var(--muted)}
      .history-list{border-top:1px solid var(--border);padding:0 14px}
      .history-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)}
      .history-row:last-child{border-bottom:0}
      .history-row>div{display:flex;flex-direction:column;gap:3px;min-width:0}
      .history-row strong{font-size:12px;color:var(--ink)}
      .history-row>div span{font-size:10px;color:var(--muted)}
      .history-state{font-size:10px;font-weight:750;white-space:nowrap}
      .history-on{color:#8b3028}.history-off{color:#686868}
      .history-empty{font-size:12px;color:var(--muted);padding:0 14px 12px}
      .settings-footnote{font-size:10px;color:var(--muted);text-align:center;margin:18px 0 0}
      .settings-alert,.settings-notice{font-size:12px;padding:10px 12px;border-radius:9px;margin:0 0 12px}
      .settings-alert{background:#f8e9e7;color:#842820;border:1px solid #ebc9c5}
      .settings-notice{background:#eaf2ec;color:#245b3d;border:1px solid #c9dfcf}
      .loading-line{padding:22px 2px;color:var(--muted);font-size:13px}
      :root[data-theme="dark"] .module-mark{background:#34312d;color:#eee8df}
      :root[data-theme="dark"] .state-button.is-off{background:#fff;color:#262626;border-color:#fff}
      :root[data-theme="dark"] .protected-line .lock-mark{background:#263b2d;color:#a8d9b8}
      :root[data-theme="dark"] .settings-alert{background:#482a27;color:#ffd8d3;border-color:#70403a}
      :root[data-theme="dark"] .settings-notice{background:#20382a;color:#b8e7c6;border-color:#365b42}
      @media(max-width:600px){
        .module-settings{padding:0 14px 28px}
        .settings-top{height:50px}
        .settings-content{margin-top:21px}
        .settings-title-row{margin-bottom:16px;align-items:center}
        .settings-title-row h1{font-size:25px}
        .settings-subtitle{font-size:12px;margin-top:5px}
        .module-count{padding:6px 9px;border-radius:8px}
        .module-count strong{font-size:17px}.module-count span{font-size:10px}
        .module-panel{border-radius:13px}
        .panel-heading{height:42px;padding:0 12px}
        .module-row{min-height:65px;padding:9px 11px;gap:10px}
        .module-mark{width:34px;height:34px;flex-basis:34px;border-radius:10px}
        .module-name{font-size:13px}
        .module-detail{font-size:10px}
        .state-button{width:59px;height:35px;flex-basis:59px;border-radius:8px}
        .protected-line{margin-top:9px;padding:11px 2px}
        .history-panel{margin-top:3px}
      }
      @media(max-width:360px){
        .module-settings{padding-left:10px;padding-right:10px}
        .settings-title-row h1{font-size:23px}
        .module-row{gap:8px;padding-left:9px;padding-right:9px}
        .module-detail{font-size:9px}
        .state-button{width:54px;flex-basis:54px}
      }
    `}</style>
  </main>;
}
