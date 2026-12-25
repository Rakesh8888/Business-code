"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";
import HeaderLocationClock from "@/components/HeaderLocationClock";

type User = { role: string } | null;
type AuditEvent = { id: string; actorName: string | null; actorEmail: string | null; actorRole: string; action: string; entityType: string; summary: string; createdAt: string };
type Report = { from: string; to: string; sales: { bills: number; sales: number; tax: number; discounts: number }; cancellations: { cancelled_bills: number; cancelled_bill_value: number; cancelling_users: number }; refunds: { refund_transactions: number; refunded_total: number; bills_refunded: number; refund_actors: number; first_refund_at: string | null; last_refund_at: string | null }; refundReasons: Array<{ reason: string; transactions: number; total: number }>; topProducts: Array<{ product_name: string; quantity: number; amount: number }>; lowStock: Array<{ id: string; name: string; sku: string; stock: number; reorder_level: number }>; expenses: { total: number } };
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
  const [cashShiftsUnavailable, setCashShiftsUnavailable] = useState(false);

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
  const activeStaff = staff.filter(item => item.active).length;

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Siva Billing ERP</div><div className="muted">Owner / Admin Dashboard</div></div>
      <div className="top-actions"><HeaderLocationClock /><ThemeToggle /><BackButton fallbackHref="/" /><Link className="secondary" href="/">ERP</Link><Link className="secondary" href="/audit">Activity History</Link><Link className="secondary" href="/sales-history">Bill History & Refunds</Link><Link className="secondary" href="/admin/staff">Staff Management</Link><Link className="secondary" href="/admin/staff-reports">Cashier Reports</Link><Link className="secondary" href="/bug-reports">Bug Reports</Link><Link className="secondary" href="/releases">Releases</Link><Link className="secondary" href="/admin/features">Module Controls</Link><Link className="secondary" href="/admin/loyalty">Loyalty Cards</Link><Link className="secondary" href="/admin/trace360">ERP Trace360 Pro</Link><Link className="secondary" href="/subscription">Subscription</Link><Link className="secondary" href="/security">Security</Link></div>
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

    {report && <section className="grid">
      <article className="card"><div className="muted">Sales total</div><div className="metric">{money(totalSales)}</div></article>
      <article className="card"><div className="muted">Bills created</div><div className="metric">{bills}</div></article>
      <article className="card"><div className="muted">Expenses</div><div className="metric">{money(totalExpenses)}</div></article>
      <article className="card"><div className="muted">Sales less expenses</div><div className="metric">{money(totalSales - totalExpenses)}</div><div className="muted small">Not net profit: purchases, cost of goods and other costs are excluded.</div></article>
      <article className="card"><div className="muted">Tax collected on sales</div><div className="metric">{money(report.sales?.tax)}</div></article>
      <article className="card"><div className="muted">Discounts</div><div className="metric">{money(report.sales?.discounts)}</div></article>
      <article className="card"><div className="muted">Cancelled bills</div><div className="metric">{Number(report.cancellations?.cancelled_bills || 0)}</div><div className="muted small">Bill value: {money(report.cancellations?.cancelled_bill_value)}</div></article>
      <article className="card"><div className="muted">Refunds recorded</div><div className="metric">{money(report.refunds?.refunded_total)}</div><div className="muted small">{Number(report.refunds?.refund_transactions || 0)} refund transactions · {Number(report.refunds?.bills_refunded || 0)} bills</div></article>
    </section>}

    <section className="card">
      <h2>Refund reasons</h2>
      {!report?.refundReasons?.length ? <p className="muted">No refunds recorded in this date range.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Reason</th><th>Transactions</th><th>Refund total</th></tr></thead><tbody>{report.refundReasons.map((item,index)=><tr key={item.reason+index}><td>{item.reason}</td><td>{item.transactions}</td><td>{money(item.total)}</td></tr>)}</tbody></table></div>}
      <p className="muted small">Cancellation and refund totals are separate. A cancelled bill is not counted as a refund until an actual payout is recorded.</p>
    </section>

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
        <Link className="action" href="/admin/staff">Open Staff Management</Link>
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


    <section className="card help-center" id="admin-user-guide">
      <div className="help-center-heading"><div><p className="eyebrow">HELP CENTER</p><h2>Help & User Guide</h2><p className="muted small">Admin instructions for daily shop operations and controls.</p></div><span className="help-mark" aria-hidden="true">?</span></div>
      <div className="help-guide-grid">
        <details className="help-topic" open><summary>Quick Start</summary><ol><li>Check the Business Overview and selected date range.</li><li>Review low stock and top-selling products.</li><li>Open ERP to create a bill or manage inventory.</li></ol></details>
        <details className="help-topic"><summary>Inventory and units</summary><ol><li>Create each product once and let the system generate its SKU.</li><li>Choose its stock unit carefully: Piece, Bottle, Sachet, Packet, Box, Carton, kg, g, L or ml.</li><li>Use the same unit consistently for purchases and sales until pack conversion is configured.</li></ol></details>
        <details className="help-topic"><summary>Cashier accounts and permissions</summary><ol><li>Create a separate login for each cashier in Staff Management.</li><li>Never share accounts; each sale must record the actual operator.</li><li>Owner can bill using the Owner account. Do not sign in as a cashier to cover a shift.</li></ol></details>
        <details className="help-topic"><summary>Cashier reports and audit</summary><ol><li>Review login and logout counts by staff member.</li><li>Compare cashier sales and products sold.</li><li>Check who cancelled a bill, who created it and the recorded reason.</li></ol></details>
        <details className="help-topic"><summary>Cash closing and payment safety</summary><ol><li>Review each cashier shift and its cash variance.</li><li>Compare expected cash with the counted cash.</li><li>A recorded UPI payment method is not proof that the bank settled the payment.</li></ol></details>
        <details className="help-topic"><summary>Security rules</summary><ul><li>Do not share passwords, OTPs or API keys.</li><li>Keep each staff member on an individual account.</li><li>Do not disable audit controls to bypass a workflow.</li></ul></details>
      </div>
    </section>

    <p className="muted small">Admin dashboard is a read-only overview. Use Bill History & Refunds for authorized bill cancellation and actual refund records, and Cashier Daily Closing for cashier shift reconciliation. Cashier login/logout counts and cancellation actors are available in Cashier Reports. Authenticated end-to-end billing workflows still require isolated test sessions; public smoke tests do not verify real sales or cash movement.</p>
  </main>;
}
