"use client";

import { useCallback, useEffect, useState } from "react";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";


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
  if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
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
  const [passwordNext, setPasswordNext] = useState("");
  const [loginPhone, setLoginPhone] = useState("");
  const [phonePassword, setPhonePassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    const checks = await Promise.allSettled([
      api<{ sessions: Session[] }>("/api/auth/security/sessions"),
      api<{ events: SecurityEvent[] }>("/api/auth/security/events"),
    ]);
    const failures: string[] = [];
    if (checks[0].status === "fulfilled") setSessions(checks[0].value.sessions);
    else failures.push("Active sessions: " + (checks[0].reason instanceof Error ? checks[0].reason.message : "Could not load."));
    if (checks[1].status === "fulfilled") setEvents(checks[1].value.events);
    else failures.push("Security activity: " + (checks[1].reason instanceof Error ? checks[1].reason.message : "Could not load."));
    setError(failures.length ? failures.join(" · ") : ""); setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);


  async function changePassword() {
    setBusy("password"); setError(""); setNotice("");
    try {
      const result = await api<{message:string}>("/api/auth/security/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword: passwordNext }),
      });
      setNotice(result.message);
      setCurrentPassword(""); setPasswordNext("");
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not change password."); }
    finally { setBusy(""); }
  }

  async function updateLoginPhone() {
    setBusy("phone"); setError(""); setNotice("");
    try {
      const result = await api<{message:string}>("/api/auth/security/phone", { method:"POST", body:JSON.stringify({ phone:loginPhone, currentPassword:phonePassword }) });
      setNotice(result.message); setPhonePassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update mobile number."); }
    finally { setBusy(""); }
  }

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
        <div className="top-actions"><ThemeToggle /><BackButton fallbackHref="/" /></div>
      </header>
      <section className="card" style={{ marginTop: 18 }}>
        <h1>Security Center</h1>
        <p className="muted">Review signed-in devices and recent security activity. Revoking a session immediately blocks that device on its next request.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        {notice && <div className="success" role="status">{notice}</div>}
        <p className="muted">Owner/Admin sign in uses mobile SMS OTP. Staff sign in uses email and password.</p>
        <section className="card" style={{padding:16,margin:"18px 0"}}>
          <h2>Set a new password</h2>
          <p className="muted">Confirm your current password to change it. Other devices will be signed out.</p>
          <div className="stack">
            <label>Current password<input className="field" type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label>
            <label>New password<input className="field" type="password" autoComplete="new-password" value={passwordNext} onChange={e=>setPasswordNext(e.target.value)}/></label>
            <p className="muted small">Use at least 12 characters, including uppercase, lowercase, a number and a symbol.</p>
            <button className="action" type="button" disabled={busy!==""||!currentPassword||!passwordNext} onClick={()=>void changePassword()}>{busy==="password"?"Updating…":"Verify and change password"}</button>
          </div>
        </section>
        <section className="card" style={{padding:16,margin:"18px 0"}}>
          <h2>Owner/Admin sign-in mobile</h2>
          <p className="muted">Enter the number that should receive SMS login codes. Include country code, for example +919876543210.</p>
          <div className="stack">
            <label>Mobile number<input className="field" type="tel" value={loginPhone} onChange={e=>setLoginPhone(e.target.value.trim())} placeholder="+919876543210" autoComplete="tel"/></label>
            <label>Current password<input className="field" type="password" value={phonePassword} onChange={e=>setPhonePassword(e.target.value)} autoComplete="current-password"/></label>
            <button className="action" type="button" disabled={busy!==""||!loginPhone||!phonePassword} onClick={()=>void updateLoginPhone()}>{busy==="phone"?"Saving…":"Save mobile number"}</button>
          </div>
        </section>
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
        
      </section>
    </main>
  );
}
