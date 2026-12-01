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
      <label>Create password (10–128 characters)<input className="field" type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required disabled={busy}/></label>
      <label>Confirm password<input className="field" type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required disabled={busy}/></label>
      <Turnstile key={captchaKey} resetKey={captchaKey} action="owner_setup" onVerify={setCaptchaToken}/>
      <button className="action" disabled={busy||!captchaToken||!setupToken||password.length<10||password!==confirmPassword}>{busy?"Setting up…":"Create Owner Account"}</button>
    </form>
    {error&&<p className="error">{error}</p>}
    <p className="muted small">This page works only once, for the registered owner email, with the private setup code configured by the administrator.</p>
    <p><Link href="/">Back to sign in</Link></p>
  </section></main>;
}
