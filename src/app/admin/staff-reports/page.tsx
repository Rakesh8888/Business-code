"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type StaffSummary = {
  staffId: string | null; staffName: string; staffEmail: string; role: string;
  loginCount: number; logoutCount: number; billsCreated: number;
  salesTotal: string | number; billsCancelled: number; lastActivity: string | null;
};
type DailyLogin = {
  date: string; staffId: string | null; staffName: string; staffEmail: string; loginCount: number;
};
type CancellationActivity = {
  saleId: string; invoiceNo: string; grandTotal: string | number;
  reason: string | null; cancelledAt: string;
  cancelledById: string | null; cancelledByName: string; cancelledByEmail: string;
  cancelledByRole: string | null;
  createdById: string | null; createdByName: string; createdByEmail: string;
};
type ProductSale = {
  staffId: string; staffName: string; staffEmail: string;
  productName: string; quantity: number | string; salesTotal: number | string; bills: number;
};
type Report = {
  from: string; to: string; timezone: string;
  staffSummary: StaffSummary[]; dailyLogins: DailyLogin[];
  productSales: ProductSale[]; cancellationActivity: CancellationActivity[];
};

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const money = (value: unknown) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2
}).format(Number(value) || 0);
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeZone: "Asia/Kolkata"
}).format(new Date(value + "T00:00:00+05:30"));
const dateTime = (value: string | null) => value
  ? new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata"
    }).format(new Date(value))
  : "—";

export default function StaffReportsPage() {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ from, to });
    fetch(`/api/admin/staff-performance?${params.toString()}`, {
      credentials: "same-origin", cache: "no-store"
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load cashier reports.");
        return data as Report;
      })
      .then(data => { if (active) setReport(data); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not load cashier reports."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [from, to]);

  const summary = report?.staffSummary || [];
  const daily = report?.dailyLogins || [];
  const cancellations = report?.cancellationActivity || [];
  const productSales = report?.productSales || [];
  const totals = summary.reduce((acc, item) => ({
    logins: acc.logins + Number(item.loginCount || 0),
    bills: acc.bills + Number(item.billsCreated || 0),
    sales: acc.sales + Number(item.salesTotal || 0),
    cancelled: acc.cancelled + Number(item.billsCancelled || 0)
  }), { logins: 0, bills: 0, sales: 0, cancelled: 0 });

  return <main className="shell">
    <header className="top">
      <div>
        <div className="brand">Cashier Performance Reports</div>
        <p className="muted">Daily cashier sign-ins, bills, sales and cancellations · India time</p>
      </div>
      <div className="top-actions">
        <ThemeToggle />
        <BackButton fallbackHref="/admin" />
        <Link className="secondary" href="/admin">Admin Dashboard</Link>
        <Link className="secondary" href="/audit">Activity History</Link>
      </div>
    </header>

    <section className="card">
      <h1>Report period</h1>
      <div className="form-grid">
        <label>From date<input className="field" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
        <label>To date<input className="field" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
      </div>
      <p className="muted small">Dates and activity timestamps are calculated using Asia/Kolkata time. Maximum range: 366 days.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && <p className="muted">Loading cashier reports…</p>}
    </section>

    <section className="grid">
      <article className="card"><div className="muted">Cashier logins</div><div className="metric">{totals.logins}</div></article>
      <article className="card"><div className="muted">Bills created</div><div className="metric">{totals.bills}</div></article>
      <article className="card"><div className="muted">Sales total</div><div className="metric">{money(totals.sales)}</div></article>
      <article className="card"><div className="muted">Cashier-created bills later cancelled</div><div className="metric">{totals.cancelled}</div></article>
    </section>

    <section className="card">
      <h2>Cashier-wise sales & activity</h2>
      {loading ? <p className="muted">Loading…</p> : summary.length === 0 ? <p className="muted">No cashier accounts found for this business.</p> :
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Cashier</th><th>Logins</th><th>Logouts</th><th>Bills</th><th>Sales</th><th>Their bills cancelled</th><th>Last activity</th></tr></thead>
          <tbody>{summary.map((item, index) => <tr key={item.staffId || item.staffEmail || index}>
            <td>{item.staffName}<div className="muted small">{item.staffEmail || "No email"}</div></td>
            <td>{item.loginCount}</td><td>{item.logoutCount}</td><td>{item.billsCreated}</td>
            <td>{money(item.salesTotal)}</td><td>{item.billsCancelled}</td><td>{dateTime(item.lastActivity)}</td>
          </tr>)}</tbody>
        </table></div>}
      <p className="muted small">Every cashier account is listed, including zero-activity days. Sales exclude cancelled bills. “Their bills cancelled” means bills originally created by that cashier and later cancelled by an authorized user; it does not claim the cashier performed the cancellation. Use Activity History → Bill cancellations to identify who cancelled each bill. Cashiers currently do not have bill-cancellation permission.</p>
    </section>

    <section className="card">
      <h2>Products sold by each cashier</h2>
      <p className="muted small">Item-level sales for completed bills only. Cancelled bills are excluded. Quantities and totals are grouped by cashier and product.</p>
      {loading ? <p className="muted">Loading…</p> : productSales.length === 0 ? <p className="muted">No completed cashier product sales in this date range.</p> :
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Cashier</th><th>Product</th><th>Quantity sold</th><th>Bills</th><th>Sales total</th></tr></thead>
          <tbody>{productSales.map((item, index) => <tr key={item.staffId + item.productName + index}>
            <td>{item.staffName}<div className="muted small">{item.staffEmail || "No email"}</div></td>
            <td>{item.productName}</td><td>{Number(item.quantity).toLocaleString("en-IN")}</td>
            <td>{item.bills}</td><td>{money(item.salesTotal)}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>

    <section className="card">
      <h2>Bill cancellation history</h2>
      <p className="muted small">Shows who actually cancelled each bill, who originally created it, the amount, reason and cancellation time. Current permissions allow Owner/Admin/Manager to cancel bills; cashiers do not currently have cancellation permission.</p>
      {loading ? <p className="muted">Loading…</p> : cancellations.length === 0 ? <p className="muted">No cancelled bills in this date range.</p> :
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Invoice</th><th>Amount</th><th>Cancelled by</th><th>Bill created by</th><th>Reason</th><th>Cancelled at</th></tr></thead>
          <tbody>{cancellations.map(item => <tr key={item.saleId}>
            <td>{item.invoiceNo}</td><td>{money(item.grandTotal)}</td>
            <td>{item.cancelledByName}<div className="muted small">{item.cancelledByEmail || "Unavailable"} · {item.cancelledByRole || "Former account"}</div></td>
            <td>{item.createdByName}<div className="muted small">{item.createdByEmail || "Unavailable"}</div></td>
            <td>{item.reason || "—"}</td><td>{dateTime(item.cancelledAt)}</td>
          </tr>)}</tbody>
        </table></div>}
      <p className="muted small">For larger date ranges, up to 500 most recent cancellations are shown. The Activity History page remains available for the complete audit trail.</p>
    </section>

    <section className="card">
      <h2>Daily cashier login count</h2>
      {loading ? <p className="muted">Loading…</p> : daily.length === 0 ? <p className="muted">No cashier login records for this date range.</p> :
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Date</th><th>Cashier</th><th>Email</th><th>Successful logins</th></tr></thead>
          <tbody>{daily.map((item, index) => <tr key={(item.staffId || item.staffEmail) + item.date + index}>
            <td>{dateLabel(item.date)}</td><td>{item.staffName}</td><td>{item.staffEmail || "—"}</td><td>{item.loginCount}</td>
          </tr>)}</tbody>
        </table></div>}
      <p className="muted small">Only successful login events are counted. Automatic session expiry, browser closure and forced revocation are not counted as user logouts.</p>
    </section>
  </main>;
}
