"use client";

import { useEffect, useState } from "react";

type EventRow = {
  id: string; actorName: string | null; actorEmail: string | null; actorRole: string;
  action: string; entityType: string; entityId: string | null; summary: string;
  beforeData: unknown; afterData: unknown; createdAt: string;
};

const dateTime = (value: string) => new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short"
}).format(new Date(value));

export default function AuditPage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = filter === "all" ? "" : `?action=${encodeURIComponent(filter)}`;
    fetch(`/api/admin/audit${query}`, { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load activity history.");
        return data as { events: EventRow[] };
      })
      .then(data => { if (active) setEvents(data.events); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not load activity history."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter]);

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Activity & Audit History</div><p className="muted">A read-only record of staff and account activity.</p></div>
      <div className="top-actions"><a className="secondary" href="/">← Dashboard</a></div>
    </header>
    <section className="grid audit-metrics">
      <div className="card"><div className="muted">Events shown</div><div className="metric">{events.length}</div></div>
      <div className="card"><div className="muted">Latest activity</div><div className="audit-latest">{events[0] ? dateTime(events[0].createdAt) : "—"}</div></div>
    </section>
    <section className="card">
      <div className="audit-toolbar">
        <div><h2>Recent activity</h2><p className="muted small">Newest records first · Up to 100 records</p></div>
        <select className="field audit-filter" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter activity">
          <option value="all">All activity</option>
          <option value="auth.login">Login</option>
          <option value="auth.logout">Logout</option>
          <option value="sale.created">Bills created</option>
          <option value="payment.received">Payments</option>
        </select>
      </div>
      {error && <div className="alert">{error}</div>}
      {loading ? <p className="muted">Loading activity…</p> : events.length === 0 ? <div className="audit-empty"><b>No activity records yet</b><p className="muted">New login, billing and payment activity will appear here after the audit migration is applied.</p></div> :
        <div className="audit-list">{events.map(event => <article className="audit-entry" key={event.id}>
          <div className="audit-entry-main">
            <div className="audit-entry-heading"><b>{event.summary}</b><span className="audit-action">{event.action}</span></div>
            <div className="muted small">{event.actorName || "Former / unavailable user"} · {event.actorEmail || event.actorRole} · {event.entityType}</div>
          </div>
          <time className="muted small">{dateTime(event.createdAt)}</time>
        </article>)}</div>}
    </section>
    <p className="muted small audit-note">Audit entries are append-only for normal application access. This screen is available only to Owner and Admin.</p>
  </main>;
}
