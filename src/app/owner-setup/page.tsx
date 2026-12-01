"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import Turnstile from "@/components/Turnstile";

async function api(body: Record<string, string>) {
  const response = await fetch("/api/auth/password/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Owner setup failed.");
  return data;
}

export default function OwnerSetupPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("sivamultiservices143.erpbilling@gmail.com");
  const [setupToken, setSetupToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await api({ fullName, email, setupToken, password, captchaToken });
      window.location.href = "/";
    } catch (e) {
      setError(e instanceof Error ? e.message : "Owner setup failed.");
      setCaptchaToken("");
      setCaptchaKey(k => k + 1);
    } finally { setBusy(false); }
  }

  return <main className="shell auth-shell"><section className="card auth-card">
    <div className="brand">Siva Billing ERP</div>
    <p className="muted">One-time first owner setup</p>
    <h1>Create Owner Account</h1>
    <form onSubmit={submit} className="stack">
      <label>Owner full name<input className="field" value={fullName} onChange={e=>setFullName(e.target.value)} maxLength={120} required disabled={busy}/></label>
      <label>Registered owner email<input className="field" type="email" value={email} onChange={e=>setEmail(e.target.value.trimStart())} required disabled={busy}/></label>
      <label>One-time setup code<input className="field" type="password" value={setupToken} onChange={e=>setSetupToken(e.target.value)} minLength={32} maxLength={256} autoComplete="off" required disabled={busy}/></label>
      <label>Create password (10–128 characters)<div style={{display:"flex",gap:8,alignItems:"center"}}><input className="field" style={{flex:1,minWidth:0}} type={showPassword?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required disabled={busy}/><button type="button" className="secondary" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"} aria-pressed={showPassword} title={showPassword?"Hide password":"Show password"} disabled={busy} style={{minWidth:44,minHeight:44,display:"inline-flex",alignItems:"center",justifyContent:"center"}}>{showPassword?<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 9 5 9 7a9.8 9.8 0 01-2.1 3.1"/><path d="M6.2 6.2C3.8 7.7 2 10 2 12c0 2 4 7 10 7a10.7 10.7 0 004.1-.8"/></svg>:<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>}</button></div></label>
      <label>Confirm password<div style={{display:"flex",gap:8,alignItems:"center"}}><input className="field" style={{flex:1,minWidth:0}} type={showConfirmPassword?"text":"password"} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required disabled={busy}/><button type="button" className="secondary" onClick={()=>setShowConfirmPassword(v=>!v)} aria-label={showConfirmPassword?"Hide confirm password":"Show confirm password"} aria-pressed={showConfirmPassword} title={showConfirmPassword?"Hide password":"Show password"} disabled={busy} style={{minWidth:44,minHeight:44,display:"inline-flex",alignItems:"center",justifyContent:"center"}}>{showConfirmPassword?<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 9 5 9 7a9.8 9.8 0 01-2.1 3.1"/><path d="M6.2 6.2C3.8 7.7 2 10 2 12c0 2 4 7 10 7a10.7 10.7 0 004.1-.8"/></svg>:<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>}</button></div></label>
      <Turnstile key={captchaKey} resetKey={captchaKey} action="owner_setup" onVerify={setCaptchaToken}/>
      <button className="action" disabled={busy||!captchaToken||!setupToken||password.length<10||password!==confirmPassword}>{busy?"Setting up…":"Create Owner Account"}</button>
    </form>
    {error&&<p className="error">{error}</p>}
    <p className="muted small">This page works only once, for the registered owner email, with the private setup code configured by the administrator.</p>
    <p><Link href="/">Back to sign in</Link></p>
  </section></main>;
}
