"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type Tier = { minimumPurchaseAmount: number; stampsAwarded: number };
type Settings = { stampsRequired: number; tiers: Tier[]; rewardDescription: string; moduleEnabled: boolean };
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

export default function LoyaltySettingsPage() {
  const [settings, setSettings] = useState<Settings>({ stampsRequired: 10,
    tiers: [{ minimumPurchaseAmount: 1000, stampsAwarded: 1 }, { minimumPurchaseAmount: 10000, stampsAwarded: 2 }],
    rewardDescription: "", moduleEnabled: false });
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
      const result = await api<{ success: boolean }>("/api/admin/loyalty/settings", {
        method: "PATCH",
        body: JSON.stringify({ stampsRequired: settings.stampsRequired, tiers: settings.tiers, rewardDescription: settings.rewardDescription }),
      });
      if (!result.success) throw new Error("The server did not confirm the settings.");
      setNotice("Loyalty slabs saved. Each bill receives stamps from only its highest matching slab.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save settings."); }
    finally { setSaving(false); }
  }

  function updateTier(index: number, key: keyof Tier, value: number) {
    setSettings(s => ({ ...s, tiers: s.tiers.map((tier, i) => i === index ? { ...tier, [key]: value } : tier) }));
  }

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Siva Billing ERP</div><div className="muted">Owner / Admin · Loyalty Settings</div></div>
      <div className="top-actions"><ThemeToggle /><BackButton fallbackHref="/admin" /><Link className="secondary" href="/admin/features">Module Controls</Link></div>
    </header>
    <section className="card">
      <p className="eyebrow">CUSTOMER RETENTION</p>
      <h1>Digital Stamp Card</h1>
      <p className="muted">Owner/Admin defines purchase slabs. A bill gets the stamp count from the single highest slab it reaches. Stamps are not multiplied for every ₹1,000. Cashiers cannot change these rules.</p>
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
          <h2>Purchase Slabs</h2>
          <p className="muted small">Each row means: if the bill is at least this amount, award this many stamps. The highest matching row is used only once.</p>
          {settings.tiers.map((tier, index) => <div className="item-row" key={index} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, alignItems: "end" }}>
            <label>Bill from (₹)
              <input className="field" type="number" min="0.01" step="0.01" value={tier.minimumPurchaseAmount}
                onChange={e => updateTier(index, "minimumPurchaseAmount", Number(e.target.value))} required />
            </label>
            <label>Stamps
              <input className="field" type="number" min="1" max="50" step="1" value={tier.stampsAwarded}
                onChange={e => updateTier(index, "stampsAwarded", Number(e.target.value))} required />
            </label>
            <button className="secondary" type="button" disabled={settings.tiers.length <= 1} onClick={() => setSettings(s => ({ ...s, tiers: s.tiers.filter((_, i) => i !== index) }))}>Remove</button>
          </div>)}
          <button className="secondary" type="button" disabled={settings.tiers.length >= 20 || Math.max(...settings.tiers.map(t => t.stampsAwarded)) >= 50}
            onClick={() => setSettings(s => {
              const highestAmount = Math.max(0, ...s.tiers.map(t => Number(t.minimumPurchaseAmount) || 0));
              const highestStamps = Math.max(0, ...s.tiers.map(t => Number(t.stampsAwarded) || 0));
              return { ...s, tiers: [...s.tiers, { minimumPurchaseAmount: Math.max(1000, highestAmount + 10000), stampsAwarded: Math.min(50, highestStamps + 1) }] };
            })}>Add Purchase Slab</button>
          <label>Reward description (optional; no automatic discount is applied)
            <textarea className="field" rows={3} maxLength={500} value={settings.rewardDescription}
              onChange={e => setSettings(s => ({ ...s, rewardDescription: e.target.value }))} placeholder="Example: Owner will decide the reward at redemption." />
          </label>
          <button className="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save Loyalty Rules"}</button>
        </form>
        <p className="muted small">Default slabs: ₹1,000 and above = 1 stamp; ₹10,000 and above = 2 stamps. Therefore ₹1,000–₹9,999 earns 1 stamp and ₹10,000–₹49,999 earns 2 stamps unless the Owner adds another slab (for example ₹50,000 = 3). A ₹50,000 or ₹1,00,000 bill will not automatically get 50 or 100 stamps. Existing cards keep their original stamp target.</p>
      </>}
    </section>
  </main>;
}
