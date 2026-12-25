"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type Settings = { stampsRequired: number; minimumBillAmount: number; rewardDescription: string; moduleEnabled: boolean };
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

export default function LoyaltySettingsPage() {
  const [settings, setSettings] = useState<Settings>({ stampsRequired: 10, minimumBillAmount: 0, rewardDescription: "", moduleEnabled: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await api<{ settings: Settings }>("/api/admin/loyalty/settings");
      setSettings(result.settings);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load loyalty settings."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await api<{ success: boolean; settings: Settings }>("/api/admin/loyalty/settings", {
        method: "PATCH",
        body: JSON.stringify({ stampsRequired: settings.stampsRequired, minimumBillAmount: settings.minimumBillAmount, rewardDescription: settings.rewardDescription }),
      });
      if (!result.success) throw new Error("The server did not confirm the settings.");
      setNotice("Loyalty rules saved. New qualifying bills will use these settings.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save settings."); }
    finally { setSaving(false); }
  }

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Siva Billing ERP</div><div className="muted">Owner / Admin · Loyalty Settings</div></div>
      <div className="top-actions"><ThemeToggle /><BackButton fallbackHref="/admin" /><Link className="secondary" href="/admin/features">Module Controls</Link></div>
    </header>
    <section className="card">
      <p className="eyebrow">CUSTOMER RETENTION</p>
      <h1>Digital Stamp Card</h1>
      <p className="muted">A customer earns one stamp for each completed, fully paid invoice that meets the minimum bill value. Cashiers cannot change these rules.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {loading ? <p className="muted">Loading settings…</p> : <>
        <div className="item-row"><strong>Module status</strong><b>{settings.moduleEnabled ? "ON" : "OFF"}</b></div>
        {!settings.moduleEnabled && <p className="muted small">Turn Digital Loyalty Stamp Cards ON from Module Controls before stamps can be earned.</p>}
        <form onSubmit={save} className="stack">
          <label>Stamps required for one completed card
            <input className="field" type="number" min="2" max="50" step="1" value={settings.stampsRequired}
              onChange={e => setSettings(s => ({ ...s, stampsRequired: Number(e.target.value) }))} required />
          </label>
          <label>Minimum qualifying bill value (₹)
            <input className="field" type="number" min="0" max="100000000" step="0.01" value={settings.minimumBillAmount}
              onChange={e => setSettings(s => ({ ...s, minimumBillAmount: Number(e.target.value) }))} required />
          </label>
          <label>Reward description (optional; no automatic discount is applied)
            <textarea className="field" rows={3} maxLength={500} value={settings.rewardDescription}
              onChange={e => setSettings(s => ({ ...s, rewardDescription: e.target.value }))} placeholder="Example: Owner will decide the reward at redemption." />
          </label>
          <button className="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save Loyalty Rules"}</button>
        </form>
        <p className="muted small">Default: 10 stamps, ₹0 minimum. Existing cards keep their original stamp target. New settings apply to cards created after the change. Reward redemption and automatic discounting are not enabled in this first version.</p>
      </>}
    </section>
  </main>;
}
