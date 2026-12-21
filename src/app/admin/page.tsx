"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";
import HeaderLocationClock from "@/components/HeaderLocationClock";

type User = { role: string } | null;
type AuditEvent = { id: string; actorName: string | null; actorEmail: string | null; actorRole: string; action: string; entityType: string; summary: string; createdAt: string };
type Report = { from: string; to: string; sales: { bills: number; sales: number; tax: number; discounts: number }; topProducts: Array<{ product_name: string; quantity: number; amount: number }>; lowStock: Array<{ id: string; name: string; sku: string; stock: number; reorder_level: number }>; expenses: { total: number } };
type Feature = { key: string; label: string; enabled: boolean };
type Staff = { id: string; role: string; active: boolean };
type ActiveSession = { userName: string | null; userEmail: string | null; role: string; userAgent: string | null; createdAt: string; lastSeenAt: string; expiresAt: string };
type CashShift = { id: string; staffName: string; staffEmail: string; role: string; openingCash: number | string; openedAt: string; closedAt: string | null; cashReceived: number | string | null; cashRefunded: number | string | null; expectedCash: number | string | null; countedCash: number | string | null; variance: number | string | null; closeNote: string | null; status: string };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const money = (value: unknown) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(value) || 0);
async function api<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

export default function AdminDashboard() {
  const [user, setUser] = useState<User>(null);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [report, setReport] = useState<Report | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [staffUnavailable, setStaffUnavailable] = useState(false);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [sessionsUnavailable, setSessionsUnavailable] = useState(false);
  const [cashShifts, setCashShifts] = useState<CashShift[]>([]);
  const [cashShiftsUnavailable, setCashShiftsUnavailable] = useState(false);\n  const [shopTown, setShopTown] = useState("");\n  const [townDraft, setTownDraft] = useState("");\n  const [editingTown, setEditingTown] = useState(false);\n  const [savingTown, setSavingTown] = useState(false);\n  const [townMessage, setTownMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const me = await api<{ user: User }>("/api/auth/me");
      if (!me.user || !["owner", "admin"].includes(me.user.role)) {
        setUser(me.user);
        setAuthorized(false);
        setError("Only Owner/Admin can access the Admin Dashboard.");
        return;
      }
      setUser(me.user);
      setAuthorized(true);
      const [summary, audit, moduleData, shiftData] = await Promise.all([
        api<Report>(`/api/reports/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
        api<{ events: AuditEvent[] }>("/api/admin/audit?limit=12"),
        api<{ features: Feature[] }>("/api/admin/features"),
        api<{ shifts: CashShift[] }>(`/api/admin/cash-shifts?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).catch(() => null)
      ]);
      const sessionData = await api<{ sessions: ActiveSession[] }>("/api/admin/sessions").catch(() => null);
      setReport(summary);
      setEvents(audit.events);
      setFeatures(moduleData.features);
      setActiveSessions(sessionData?.sessions ?? []);
      setSessionsUnavailable(sessionData === null);
      setCashShifts(shiftData?.shifts ?? []);
      setCashShiftsUnavailable(shiftData === null);
      setStaffUnavailable(false);
      if (moduleData.features.some(item => item.key === "staff" && item.enabled)) {
        try {
          const staffData = await api<{ staff: Staff[] }>("/api/staff");
          setStaff(staffData.staff);
        } catch {
          setStaffUnavailable(true);
          setStaff([]);
        }
      } else {
        setStaff([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Admin Dashboard.");
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => { void load(); }, [load]);

  if (!authorized && !loading) {
    return <main className="shell"><section className="card"><h1>Admin Dashboard</h1><p className="alert" role="alert">{error || "Access restricted."}</p><BackButton fallbackHref="/" /></section></main>;
  }

  const bills = Number(report?.sales?.bills || 0);
  const totalSales = Number(report?.sales?.sales || 0);
  const totalExpenses = Number(report?.expenses?.total || 0);
  const activeStaff = staff.filter(item => item.active).length;\n\n  async function saveShopTown() {\n    setSavingTown(true); setTownMessage("");\n    try {\n      const response = await fetch("/api/business/registered-town", { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ town: townDraft }) });\n      const data = await response.json().catch(() => ({}));\n      if (!response.ok) throw new Error(data.error || "Could not update shop town.");\n      setShopTown(data.city || townDraft.trim()); setTownDraft(data.city || townDraft.trim()); setEditingTown(false);\n      window.location.reload();\n    } catch (err) { setTownMessage(err instanceof Error ? err.message : "Could not update shop town."); }\n    finally { setSavingTown(false); }\n  }

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Siva Billing ERP</div><div className="muted">Owner / Admin Dashboard</div></div>
      <div className="top-actions"><HeaderLocationClock /><ThemeToggle /><BackButton fallbackHref="/" /><Link className="secondary" href="/">ERP</Link><Link className="secondary" href="/audit">Activity History</Link><Link className="secondary" href="/admin/staff-reports">Cashier Reports</Link><Link className="secondary" href="/bug-reports">Bug Reports</Link><Link className="secondary" href="/releases">Releases</Link><Link className="secondary" href="/admin/features">Module Controls</Link><Link className="secondary" href="/subscription">Subscription</Link><Link className="secondary" href="/security">Security</Link></div>
    </header>

    <section className="card">
      <div className="audit-toolbar">
        <div><h1>Business Overview</h1><p className="muted small">Tenant-scoped summary from the selected date range.</p></div>
        <button className="secondary" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
      </div>
      <div className="form-grid">
        <label>From<input className="field" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
        <label>To<input className="field" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && <p className="muted">Loading dashboard…</p>}
    </section>

    <section className="card">
      <div className="audit-toolbar">
        <div><h2>Admin Details · Shop Location</h2><p className="muted small">Only Owner/Admin can change the registered shop town. The updated town appears in the ERP header.</p></div>
        {!editingTown && <button className="secondary" type="button" onClick={() => { setTownDraft(shopTown); setEditingTown(true); setTownMessage(""); }}>Edit town</button>}
      </div>
      {editingTown ? <div className="form-grid">
        <label>Shop town / city<input className="field" value={townDraft} maxLength={80} onChange={event => setTownDraft(event.target.value)} placeholder="Enter shop town or city" required /></label>
        <div className="top-actions"><button className="action" type="button" disabled={savingTown || !townDraft.trim()} onClick={() => void saveShopTown()}>{savingTown ? "Saving…" : "Save town"}</button><button className="secondary" type="button" disabled={savingTown} onClick={() => { setTownDraft(shopTown); setEditingTown(false); setTownMessage(""); }}>Cancel</button></div>
      </div> : <p><b>Registered shop town:</b> {shopTown || "Not set"}</p>}
      {townMessage && <p className="alert" role="status">{townMessage}</p>}
    </section>

    {report && <section className="grid">
      <article className="card"><div className="muted">Sales total</div><div className="metric">{money(totalSales)}</div></article>
      <article className="card"><div className="muted">Bills created</div><div className="metric">{bills}</div></article>
      <article className="card"><div className="muted">Expenses</div><div className="metric">{money(totalExpenses)}</div></article>
      <article className="card"><div className="muted">Sales less expenses</div><div className="metric">{money(totalSales - totalExpenses)}</div><div className="muted small">Not net profit: purchases, cost of goods and other costs are excluded.</div></article>
      <article className="card"><div className="muted">Tax collected on sales</div><div className="metric">{money(report.sales?.tax)}</div></article>
      <article className="card"><div className="muted">Discounts</div><div className="metric">{money(report.sales?.discounts)}</div></article>
    </section>}

    <section className="work-grid">
      <article className="card">
        <h2>Low Stock</h2>
        {!report?.lowStock?.length ? <p className="muted">No low-stock products in this report.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Product</th><th>SKU</th><th>Stock</th><th>Reorder at</th></tr></thead><tbody>{report.lowStock.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.sku}</td><td>{item.stock}</td><td>{item.reorder_level}</td></tr>)}</tbody></table></div>}
      </article>
      <article className="card">
        <h2>Top Selling Products</h2>
        {!report?.topProducts?.length ? <p className="muted">No sales in this date range.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Product</th><th>Qty</th><th>Sales</th></tr></thead><tbody>{report.topProducts.map((item, index) => <tr key={item.product_name + index}><td>{item.product_name}</td><td>{item.quantity}</td><td>{money(item.amount)}</td></tr>)}</tbody></table></div>}
      </article>
    </section>

    <section className="work-grid">
      <article className="card">
        <h2>Staff Snapshot</h2>
        {staffUnavailable ? <p className="muted">Staff list could not be loaded. Check the Staff module and permissions.</p> : <><div className="metric">{activeStaff}</div><p className="muted small">Active staff accounts · {staff.length} total accounts</p></>}
        <Link className="action" href="/">Open Staff Management</Link>
      </article>
      <article className="card">
        <h2>Optional Modules</h2>
        {features.length === 0 ? <p className="muted">Module settings unavailable.</p> : <div className="stack">{features.map(item => <div className="item-row" key={item.key}><span>{item.label}</span><b>{item.enabled ? "ON" : "OFF"}</b></div>)}</div>}
        <Link className="secondary" href="/admin/features">Manage modules</Link>
      </article>
    </section>

    <section className="card">
      <div className="audit-toolbar"><div><h2>Cashier Shift Closing</h2><p className="muted small">Cash reconciliation for the selected date range · India time · Up to 500 shifts</p></div><Link className="secondary" href="/cash-closing">Open cashier closing</Link></div>
      {cashShiftsUnavailable ? <p className="muted">Cash shift records could not be loaded. Check migration 012 on the TEST database.</p> : cashShifts.length === 0 ? <p className="muted">No cashier shifts opened in this date range.</p> :
        <div className="table-wrap"><table className="table"><thead><tr><th>Cashier</th><th>Opened</th><th>Status</th><th>Opening</th><th>Cash received</th><th>Cash refunded</th><th>Expected</th><th>Counted</th><th>Variance</th></tr></thead><tbody>
          {cashShifts.map(item => <tr key={item.id}>
            <td>{item.staffName}<div className="muted small">{item.staffEmail} · {item.role}</div></td>
            <td>{new Date(item.openedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
            <td>{item.status === "open" ? "Open" : "Closed"}</td>
            <td>{money(item.openingCash)}</td><td>{item.cashReceived == null ? "—" : money(item.cashReceived)}</td><td>{item.cashRefunded == null ? "—" : money(item.cashRefunded)}</td>
            <td>{item.expectedCash == null ? "—" : money(item.expectedCash)}</td><td>{item.countedCash == null ? "—" : money(item.countedCash)}</td>
            <td>{item.variance == null ? "—" : money(item.variance)}{item.closeNote && <div className="muted small">{item.closeNote}</div>}</td>
          </tr>)}
        </tbody></table></div>}
    </section>

    <section className="card">
      <div className="audit-toolbar"><div><h2>Active Staff Sessions</h2><p className="muted small">Read-only view · Active sessions seen within the last 4 hours · Maximum 100</p></div></div>
      {sessionsUnavailable ? <p className="muted">Active sessions could not be loaded.</p> : activeSessions.length === 0 ? <p className="muted">No active sessions found.</p> :
        <div className="table-wrap"><table className="table"><thead><tr><th>Staff</th><th>Role</th><th>Device</th><th>Last activity</th><th>Session expires</th></tr></thead><tbody>
          {activeSessions.map((item, index) => <tr key={item.userEmail + item.createdAt + index}>
            <td>{item.userName || "User"}<div className="muted small">{item.userEmail || "No email"}</div></td>
            <td>{item.role}</td>
            <td>{/android/i.test(item.userAgent || "") ? "Android" : /iphone|ipad|ios/i.test(item.userAgent || "") ? "Apple" : /windows/i.test(item.userAgent || "") ? "Windows" : /macintosh|mac os/i.test(item.userAgent || "") ? "Mac" : item.userAgent ? "Other browser" : "Unknown"}</td>
            <td>{new Date(item.lastSeenAt).toLocaleString("en-IN")}</td>
            <td>{new Date(item.expiresAt).toLocaleString("en-IN")}</td>
          </tr>)}
        </tbody></table></div>}
    </section>

    <section className="card">
      <div className="audit-toolbar"><div><h2>Recent Activity</h2><p className="muted small">Latest 12 events. Full history is read-only.</p></div><Link className="secondary" href="/audit">View all</Link></div>
      {!events.length ? <p className="muted">No audit events available yet.</p> : <div className="audit-list">{events.map(event => <article className="audit-entry" key={event.id}><div className="audit-entry-main"><b>{event.summary}</b><div className="muted small">{event.actorName || event.actorEmail || event.actorRole} · {event.action}</div></div><time className="muted small">{new Date(event.createdAt).toLocaleString("en-IN")}</time></article>)}</div>}
    </section>

    <p className="muted small">Admin dashboard is read-only. Bill cancellation/refund and cashier cash closing are implemented in the Test branch; migration 012 and live workflow tests are still required. Session monitoring is read-only and approximate.</p>
  </main>;
}
