"use client";

import { useEffect, useState } from "react";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type EventRow = {
  id: string; actorName: string | null; actorEmail: string | null; actorRole: string;
  action: string; entityType: string; entityId: string | null; summary: string;
  beforeData: unknown; afterData: unknown; userAgent: string | null; createdAt: string;
};

const dateTime = (value: string) => new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short"
}).format(new Date(value));

const roleLabel = (role: string) => ({
  owner: "Owner", admin: "Admin", manager: "Manager", cashier: "Cashier"
}[role] || role);

const deviceLabel = (value: string | null) => {
  if (!value) return "Device details unavailable";
  if (/android/i.test(value)) return "Android device";
  if (/iphone|ipad|ios/i.test(value)) return "Apple device";
  if (/windows/i.test(value)) return "Windows device";
  if (/macintosh|mac os/i.test(value)) return "Mac device";
  if (/linux/i.test(value)) return "Linux device";
  return "Browser / other device";
};

export default function AuditPage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ limit: "200" });
    if (filter !== "all") params.set("action", filter);
    if (roleFilter !== "all") params.set("role", roleFilter);
    fetch(`/api/admin/audit?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load activity history.");
        return data as { events: EventRow[] };
      })
      .then(data => { if (active) setEvents(data.events); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not load activity history."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter, roleFilter]);

  const loginCount = events.filter(event => event.action === "auth.login").length;
  const logoutCount = events.filter(event => event.action === "auth.logout").length;

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Activity & Audit History</div><p className="muted">Read-only staff and account activity, including cashier sign-ins and sign-outs.</p></div>
      <div className="top-actions"><ThemeToggle /><BackButton fallbackHref="/" /></div>
    </header>
    <section className="grid audit-metrics">
      <div className="card"><div className="muted">Events shown</div><div className="metric">{events.length}</div></div>
      <div className="card"><div className="muted">Logins shown</div><div className="metric">{loginCount}</div></div>
      <div className="card"><div className="muted">Logouts shown</div><div className="metric">{logoutCount}</div></div>
      <div className="card"><div className="muted">Latest activity</div><div className="audit-latest">{events[0] ? dateTime(events[0].createdAt) : "—"}</div></div>
    </section>
    <section className="card">
      <div className="audit-toolbar">
        <div><h2>Staff login & logout history</h2><p className="muted small">Newest records first · Up to 200 records · Owner/Admin only</p></div>
        <div className="form-grid">
          <select className="field audit-filter" value={roleFilter} onChange={e => setRoleFilter(e.target.value)} aria-label="Filter by staff role">
            <option value="all">All roles</option>
            <option value="cashier">Cashier</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
            <option value="owner">Owner</option>
          </select>
          <select className="field audit-filter" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter activity type">
            <option value="all">All activity</option>
            <option value="auth.login">Login</option>
            <option value="auth.logout">Logout</option>
            <option value="sale.created">Bills created</option>
            <option value="payment.received">Payments</option>
            <option value="sale.cancelled">Bill cancellations</option>
            <option value="sale.refund_paid">Refunds</option>
            <option value="cash_shift.opened">Cash shifts opened</option>
            <option value="cash_shift.closed">Cash shifts closed</option>
          </select>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {loading ? <p className="muted">Loading activity…</p> : events.length === 0 ? <div className="audit-empty"><b>No matching activity records</b><p className="muted">Successful staff login and logout events will appear here. Existing records are shown only after the audit migration has been applied.</p></div> :
        <div className="audit-list">{events.map(event => <article className="audit-entry" key={event.id}>
          <div className="audit-entry-main">
            <div className="audit-entry-heading"><b>{event.summary}</b><span className="audit-action">{event.action === "auth.login" ? "LOGIN" : event.action === "auth.logout" ? "LOGOUT" : event.action}</span></div>
            <div className="muted small">{event.actorName || "Former / unavailable user"} · {event.actorEmail || "No email"} · {roleLabel(event.actorRole)}</div>
            <div className="muted small">{deviceLabel(event.userAgent)}</div>
          </div>
          <time className="muted small">{dateTime(event.createdAt)}</time>
        </article>)}</div>}
    </section>
    <p className="muted small audit-note">Successful logins and explicit logouts are recorded from the server-side session lifecycle. Automatic expiry, forced revocation, browser closure, and power loss are not recorded as a user logout. Device labels are inferred from the browser user-agent and may be approximate.</p>
  </main>;
}
