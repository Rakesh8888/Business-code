"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";


type PasskeyItem = {id:string;label:string;deviceType:string;backedUp:boolean;createdAt:string;lastUsedAt?:string|null};
function fromB64url(value:string){const padded=value.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((value.length+3)%4);return Uint8Array.from(atob(padded),x=>x.charCodeAt(0));}
function toB64url(value:ArrayBuffer){return btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");}
function registrationPayload(credential:PublicKeyCredential){
 const response=credential.response as AuthenticatorAttestationResponse;
 return {id:credential.id,rawId:toB64url(credential.rawId),type:credential.type,clientExtensionResults:credential.getClientExtensionResults(),response:{attestationObject:toB64url(response.attestationObject),clientDataJSON:toB64url(response.clientDataJSON),transports:response.getTransports?.()||[]}};
}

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
  const [mfa, setMfa] = useState<{enabled:boolean;recoveryCodesRemaining:number}>({enabled:false,recoveryCodesRemaining:0});
  const [totpSecret, setTotpSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [rotateCode, setRotateCode] = useState("");
  const [passwordNext, setPasswordNext] = useState("");
  const [passwordTotp, setPasswordTotp] = useState("");
  const [passkeys,setPasskeys]=useState<PasskeyItem[]>([]);
  const [passkeyPassword,setPasskeyPassword]=useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    const checks = await Promise.allSettled([
      api<{ sessions: Session[] }>("/api/auth/security/sessions"),
      api<{ events: SecurityEvent[] }>("/api/auth/security/events"),
      api<{enabled:boolean;recoveryCodesRemaining:number}>("/api/auth/security/mfa/enroll"),
    ]);
    const failures: string[] = [];
    if (checks[0].status === "fulfilled") setSessions(checks[0].value.sessions);
    else failures.push("Active sessions: " + (checks[0].reason instanceof Error ? checks[0].reason.message : "Could not load."));
    if (checks[1].status === "fulfilled") setEvents(checks[1].value.events);
    else failures.push("Security activity: " + (checks[1].reason instanceof Error ? checks[1].reason.message : "Could not load."));
    if (checks[2].status === "fulfilled") {
      setMfa(checks[2].value);
      if (checks[2].value.enabled) {
        try {
          const pk = await api<{passkeys:PasskeyItem[]}>("/api/auth/security/passkeys");
          setPasskeys(pk.passkeys);
        } catch (err) {
          failures.push("Passkeys: " + (err instanceof Error ? err.message : "Could not load."));
        }
      } else {
        // Passkey management is not needed until authenticator MFA is enabled.
        setPasskeys([]);
      }
    } else {
      failures.push("Authenticator status: " + (checks[2].reason instanceof Error ? checks[2].reason.message : "Could not load."));
      setPasskeys([]);
    }
    setError(failures.length ? failures.join(" · ") : ""); 
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);


  async function addPasskey(){
    setBusy("passkey");setError("");setNotice("");
    try{
      if(!window.PublicKeyCredential||!navigator.credentials?.create)throw new Error("This browser or device does not support passkeys.");
      const options=await api<Omit<PublicKeyCredentialCreationOptions,"challenge"|"user"|"excludeCredentials"> & {challenge:string;user:{id:string;name:string;displayName:string};excludeCredentials?:Array<Omit<PublicKeyCredentialDescriptor,"id"> & {id:string}>}>("/api/auth/passkeys/register/options",{method:"POST",body:JSON.stringify({currentPassword:passkeyPassword})});
      const publicKey={...options,challenge:fromB64url(options.challenge),user:{...options.user,id:fromB64url(options.user.id)},excludeCredentials:(options.excludeCredentials||[]).map(x=>({...x,id:fromB64url(x.id)}))} as PublicKeyCredentialCreationOptions;
      const credential=await navigator.credentials.create({publicKey});
      if(!(credential instanceof PublicKeyCredential))throw new Error("Passkey creation was cancelled.");
      await api("/api/auth/passkeys/register/verify",{method:"POST",body:JSON.stringify({response:registrationPayload(credential),label:navigator.userAgent.slice(0,70)||"This device"})});
      setPasskeyPassword("");
      setNotice("Passkey registered successfully on this device.");
      await refresh();
    }catch(err){setError(err instanceof Error?err.message:"Passkey registration failed.");}
    finally{setBusy("");}
  }
  async function removePasskey(id:string){
    if(!window.confirm("Remove this passkey from your account?"))return;
    setBusy("passkey");setError("");setNotice("");
    try{await api("/api/auth/security/passkeys",{method:"DELETE",body:JSON.stringify({id})});setNotice("Passkey removed.");await refresh();}
    catch(err){setError(err instanceof Error?err.message:"Could not remove passkey.");}
    finally{setBusy("");}
  }

  async function startMfa() {
    setBusy("mfa");
    setError(""); setNotice(""); setRecoveryCodes([]);
    try {
      const result=await api<{secret:string}>("/api/auth/security/mfa/enroll",{method:"POST"});
      setTotpSecret(result.secret);
      setNotice("Add this secret to your authenticator app, then enter its 6-digit code.");
    } catch(err) { setError(err instanceof Error?err.message:"Could not start MFA setup."); }
    finally { setBusy(""); }
  }
  async function verifyMfa() {
    setBusy("mfa");
    setError(""); setNotice("");
    try {
      const result=await api<{success:boolean;recoveryCodes:string[]}>("/api/auth/security/mfa/verify",{method:"POST",body:JSON.stringify({code:totpCode})});
      setRecoveryCodes(result.recoveryCodes);
      setTotpSecret(""); setTotpCode("");
      setNotice("MFA enabled. Save these recovery codes in a secure place.");
      await refresh();
    } catch(err) { setError(err instanceof Error?err.message:"Could not verify authenticator code."); }
    finally { setBusy(""); }
  }

  async function rotateRecoveryCodes() {
    setBusy("recovery"); setError(""); setNotice(""); setRecoveryCodes([]);
    try {
      const result = await api<{success:boolean;recoveryCodes:string[]}>("/api/auth/security/mfa/recovery", {
        method: "POST", body: JSON.stringify({ code: rotateCode }),
      });
      setRecoveryCodes(result.recoveryCodes);
      setRotateCode("");
      setNotice("Recovery codes replaced. Save the new codes; all previous codes are invalid.");
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not rotate recovery codes."); }
    finally { setBusy(""); }
  }

  async function changePassword() {
    setBusy("password"); setError(""); setNotice("");
    try {
      const result = await api<{message:string}>("/api/auth/security/password", {
        method: "POST",
        body: JSON.stringify({ newPassword: passwordNext, totpCode: passwordTotp }),
      });
      setNotice(result.message);
      setPasswordNext(""); setPasswordTotp("");
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not change password."); }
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
        <Link href="/">Back to ERP</Link>
      </header>
      <section className="card" style={{ marginTop: 18 }}>
        <h1>Security Center</h1>
        <p className="muted">Review signed-in devices and recent security activity. Revoking a session immediately blocks that device on its next request.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        {notice && <div className="success" role="status">{notice}</div>}
        <section className="card" style={{padding:16,margin:"18px 0"}}>
          <h2 id="authenticator-mfa">Authenticator app</h2>
          <p className="muted">{mfa.enabled?"Two-step sign-in is enabled for this account.":"Add an authenticator app for a second sign-in factor."} Recovery codes remaining: {mfa.recoveryCodesRemaining}</p>
          {!mfa.enabled && !totpSecret && <button className="action" type="button" disabled={busy!==""} onClick={()=>void startMfa()}>{busy==="mfa"?"Preparing…":"Set up authenticator MFA"}</button>}
          {totpSecret && <div className="stack">
            <p>In Google Authenticator or Microsoft Authenticator, choose manual setup and enter this key:</p>
            <code style={{display:"block",overflowWrap:"anywhere",padding:12,background:"var(--surface, #f3f4f6)"}}>{totpSecret}</code>
            <button type="button" className="secondary" onClick={()=>void navigator.clipboard?.writeText(totpSecret)}>Copy secret</button>
            <label>6-digit authenticator code<input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totpCode} onChange={e=>setTotpCode(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>
            <button className="action" type="button" disabled={busy!==""||totpCode.length!==6} onClick={()=>void verifyMfa()}>{busy==="mfa"?"Verifying…":"Verify and enable MFA"}</button>
          </div>}
          {recoveryCodes.length>0 && <div className="stack">
            <strong>One-time recovery codes — save now</strong>
            <p className="muted small">Each code can be used once. They are not shown again.</p>
            <code style={{display:"block",whiteSpace:"pre-wrap",padding:12,background:"var(--surface, #f3f4f6)"}}>{recoveryCodes.join("\n")}</code>
            <button className="secondary" type="button" onClick={()=>void navigator.clipboard?.writeText(recoveryCodes.join("\n"))}>Copy recovery codes</button>
          </div>}
        </section>
        {mfa.enabled && <section className="card" style={{padding:16,margin:"18px 0"}}>
          <h2>Rotate recovery codes</h2>
          <p className="muted">Verify with your current authenticator. All previous recovery codes will stop working.</p>
          <label>6-digit authenticator code<input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={rotateCode} onChange={e=>setRotateCode(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>
          <button className="secondary" type="button" disabled={busy!==""||rotateCode.length!==6} onClick={()=>void rotateRecoveryCodes()}>{busy==="recovery"?"Rotating…":"Generate new recovery codes"}</button>
        </section>}
        <section className="card" style={{padding:16,margin:"18px 0"}}>
          <h2>Set a new password</h2>
          <p className="muted">You do not need your old password. Confirm your identity with your authenticator app, then create a new password. Other devices will be signed out.</p>
          {!mfa.enabled ? (
            <div className="stack">
              <p className="muted">Authenticator verification is not enabled yet. Set up MFA above before changing your password.</p>
              <button className="secondary" type="button" onClick={()=>document.getElementById("authenticator-mfa")?.scrollIntoView({behavior:"smooth",block:"center"})}>Set up authenticator</button>
            </div>
          ) : (
            <div className="stack">
              <label>New password<input className="field" type="password" autoComplete="new-password" placeholder="Create a strong new password" value={passwordNext} onChange={e=>setPasswordNext(e.target.value)}/></label>
              <p className="muted small">Use at least 12 characters, including uppercase, lowercase, a number and a symbol.</p>
              <label>6-digit authenticator code<input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Enter code from your authenticator app" value={passwordTotp} onChange={e=>setPasswordTotp(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>
              <button className="action" type="button" disabled={busy!==""||!passwordNext||passwordTotp.length!==6} onClick={()=>void changePassword()}>{busy==="password"?"Updating…":"Verify and set new password"}</button>
            </div>
          )}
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
        <p className="muted small" style={{ marginTop: 20 }}>Owner accounts must enable authenticator MFA before using ERP features. Passkeys are managed above. Passkey login is enabled through the sign-in screen when configured.</p>
      </section>
    </main>
  );
}
