"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type Feature = { key: string; label: string; description: string; enabled: boolean; planAllowed: boolean; updatedAt: string | null };
type AuditEvent = { id: string; featureKey: string; oldEnabled: boolean; newEnabled: boolean; createdAt: string; changedBy: string };

const moduleCopy: Record<string, { title: string; detail: string; mark: string }> = {
  purchases: { title: "Purchases", detail: "Stock purchases and suppliers", mark: "P" },
  expenses: { title: "Expenses", detail: "Track business spending", mark: "₹" },
  reports: { title: "Reports", detail: "Sales and stock insights", mark: "R" },
  dues: { title: "Customer Dues", detail: "Balances and collections", mark: "₹" },
  staff: { title: "Staff", detail: "Team accounts and access", mark: "S" },
  online_orders: { title: "Online Orders", detail: "Orders from marketplaces and local delivery apps", mark: "O" },
  trace360: { title: "ERP Trace360", detail: "Multi-branch tracking, bill verification and incident monitoring · Pro", mark: "T" },
  loyalty: { title: "Digital Loyalty Cards", detail: "10-stamp rewards for qualifying completed bills", mark: "★" },
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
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
    setLoading(true);
    setError("");
    try {
      const me = await api<{ user: { role: string } | null }>("/api/auth/me");
      if (!me.user || !["owner", "admin"].includes(me.user.role)) {
        setAuthorized(false);
        setError("Only Owner/Admin can access these settings.");
        return;
      }
      setAuthorized(true);
      const [data, history] = await Promise.all([
        api<{ features: Feature[] }>("/api/admin/features"),
        api<{ events: AuditEvent[] }>("/api/admin/features/audit"),
      ]);
      setFeatures(data.features);
      setAudit(history.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const visibleFeatures = useMemo(() => features.filter(f => f.key !== "restaurant"), [features]);
  const enabledCount = visibleFeatures.filter(f => f.enabled).length;

  async function toggle(feature: Feature) {
    if (busy) return;
    const nextEnabled = !feature.enabled;
    setBusy(feature.key);
    setError("");
    setNotice("");
    try {
      const result = await api<{ success: boolean; enabled: boolean; featureKey: string }>(
        "/api/admin/features",
        { method: "PATCH", body: JSON.stringify({ featureKey: feature.key, enabled: nextEnabled }) },
      );
      if (!result.success || result.featureKey !== feature.key || result.enabled !== nextEnabled) {
        throw new Error("The server did not confirm this module change. Refresh and try again.");
      }
      setFeatures(current => current.map(item =>
        item.key === feature.key ? { ...item, enabled: result.enabled } : item
      ));
      setNotice(`${moduleCopy[feature.key]?.title || feature.label} turned ${result.enabled ? "ON" : "OFF"}.`);
      try {
        const history = await api<{ events: AuditEvent[] }>("/api/admin/features/audit");
        setAudit(history.events);
      } catch {
        // The module change is already confirmed; history can be refreshed separately.
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this setting.");
      try {
        const latest = await api<{ features: Feature[] }>("/api/admin/features");
        setFeatures(latest.features);
      } catch {
        // Keep the original save error visible.
      }
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="shell module-settings">
      <header className="settings-top">
        <BackButton fallbackHref="/" />
        <span className="top-caption">SIVA BILLING ERP</span>
        <span className="top-spacer" />
        <ThemeToggle />
      </header>

      <section className="settings-content">
        <div className="settings-title-row">
          <div>
            <p className="eyebrow">BUSINESS SETTINGS</p>
            <h1>Modules</h1>
            <p className="settings-subtitle">Turn optional features on or off.</p>
          </div>
          <div className="module-count"><strong>{enabledCount}</strong><span>of {visibleFeatures.length} ON</span></div>
        </div>

        {error && <div className="settings-alert" role="alert">{error}</div>}
        {notice && <div className="settings-notice" role="status">✓ {notice}</div>}

        {loading ? <div className="loading-line">Loading modules…</div> : !authorized ? (
          <div className="loading-line">Sign in with an Owner or Admin account.</div>
        ) : (
          <>
            <section className="module-panel" aria-label="Optional modules">
              <div className="panel-heading"><h2>Optional modules</h2><span>Tap a switch to change</span></div>
              <div className="module-list">
                {visibleFeatures.map(feature => {
                  const copy = moduleCopy[feature.key] || { title: feature.label, detail: feature.description, mark: "•" };
                  const isBusy = busy === feature.key;
                  return (
                    <div className="module-row" key={feature.key}>
                      <div className="module-mark" aria-hidden="true">{copy.mark}</div>
                      <div className="module-copy">
                        <span className="module-name">{copy.title}</span>
                        <span className="module-detail">{copy.detail}{!feature.planAllowed ? " · Not included in current plan" : ""}</span>
                      </div>
                      <button
                        type="button"
                        className={feature.enabled ? "state-button is-on" : "state-button is-off"}
                        disabled={Boolean(busy)}
                        aria-pressed={feature.enabled}
                        aria-label={feature.planAllowed ? `${copy.title}: currently ${feature.enabled ? "ON" : "OFF"}. Turn ${feature.enabled ? "off" : "on"}` : `${copy.title}: not included in the current plan`}
                        onClick={() => void toggle(feature)}
                      >
                        {isBusy ? "Saving…" : feature.enabled ? "ON" : "OFF"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="protected-line">
              <span className="lock-mark" aria-hidden="true">✓</span>
              <div><strong>Essential features are protected</strong><p>Billing · Inventory · Sign-in · Security · Audit history</p></div>
            </div>

            <details className="history-panel">
              <summary><span>Change history</span><span className="history-count">{audit.length} recent</span></summary>
              {audit.length === 0 ? <p className="history-empty">No changes recorded.</p> : (
                <div className="history-list">
                  {audit.map(event => (
                    <div className="history-row" key={event.id}>
                      <div><strong>{moduleCopy[event.featureKey]?.title || event.featureKey}</strong><span>{new Date(event.createdAt).toLocaleString("en-IN")}</span></div>
                      <span className={event.newEnabled ? "history-state history-on" : "history-state history-off"}>{event.oldEnabled ? "ON" : "OFF"} → {event.newEnabled ? "ON" : "OFF"}</span>
                    </div>
                  ))}
                </div>
              )}
            </details>
          </>
        )}
        <p className="settings-footnote">Only Owner and Admin can change module settings.</p>
      </section>
    </main>
  );
}
