"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Session = {
  id: string;
  deviceLabel?: string | null;
  userAgent?: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
};
type SecurityEvent = {
  id: string;
  eventType: string;
  outcome: string;
  details: Record<string, unknown>;
  createdAt: string;
};
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
function date(value: string) {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
export default function SecurityPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [s, e] = await Promise.all([
        api<{ sessions: Session[] }>("/api/auth/security/sessions"),
        api<{ events: SecurityEvent[] }>("/api/auth/security/events"),
      ]);
      setSessions(s.sessions);
      setEvents(e.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load security information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function revoke(sessionId: string) {
    setBusy(sessionId);
    setError("");
    setNotice("");
    try {
      await api("/api/auth/security/sessions", {
        method: "DELETE",
        body: JSON.stringify({ sessionId }),
      });
      setNotice("Selected device session has been signed out.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke session.");
    } finally {
      setBusy("");
    }
  }

  async function revokeOthers() {
    if (!window.confirm("Sign out all other devices? This device will remain signed in.")) return;
    setBusy("all");
    setError("");
    setNotice("");
    try {
      await api("/api/auth/security/sessions", {
        method: "DELETE",
        body: JSON.stringify({ revokeAll: true }),
      });
      setNotice("All other device sessions have been revoked.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke other sessions.");
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="shell">
      <header className="top">
        <div><div className="brand">Siva Billing ERP</div><div className="muted">Account protection and sign-in activity</div></div>
        <Link href="/">Back to ERP</Link>
      </header>
      <section className="card" style={{ marginTop: 18 }}>
        <h1>Security Center</h1>
        <p className="muted">Review signed-in devices and recent security activity. Revoking a session immediately blocks that device on its next request.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        {notice && <div className="success" role="status">{notice}</div>}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h2>Active sessions</h2>
          <button className="secondary" type="button" onClick={revokeOthers} disabled={loading || busy !== "" || sessions.filter(s => !s.current).length === 0}>
            {busy === "all" ? "Revoking…" : "Sign out other devices"}
          </button>
        </div>
        {loading ? <p className="muted">Loading security information…</p> : sessions.length === 0 ? <p className="muted">No active sessions found.</p> : (
          <div className="stack">
            {sessions.map(s => (
              <article key={s.id} className="card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <strong>{s.deviceLabel || "Signed-in device"} {s.current ? "· This device" : ""}</strong>
                  {!s.current && <button className="secondary" type="button" onClick={() => void revoke(s.id)} disabled={busy !== ""}>{busy === s.id ? "Signing out…" : "Sign out"}</button>}
                </div>
                <p className="muted small">Last active: {date(s.lastSeenAt)}</p>
                <p className="muted small">Signed in: {date(s.createdAt)} · Expires: {date(s.expiresAt)}</p>
                {s.userAgent && <p className="muted small" style={{ overflowWrap: "anywhere" }}>{s.userAgent}</p>}
              </article>
            ))}
          </div>
        )}
        <h2 style={{ marginTop: 28 }}>Recent security activity</h2>
        {loading ? <p className="muted">Loading activity…</p> : events.length === 0 ? <p className="muted">No recorded security events yet.</p> : (
          <div className="stack">
            {events.map(event => (
              <div key={event.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, borderBottom: "1px solid var(--border, #ddd)", padding: "10px 0", flexWrap: "wrap" }}>
                <div><strong>{event.eventType.replaceAll(".", " ")}</strong><div className="muted small">{event.outcome}</div></div>
                <time className="muted small">{date(event.createdAt)}</time>
              </div>
            ))}
          </div>
        )}
        <p className="muted small" style={{ marginTop: 20 }}>Multi-factor authentication and passkey controls are not enabled in this release yet. Do not treat this page as proof that MFA is active.</p>
      </section>
    </main>
  );
}
