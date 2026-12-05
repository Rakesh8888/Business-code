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

function EyeIcon({ visible }: { visible: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {visible ? <>
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.1-2.2 3.1" />
      <path d="M6.2 6.2C3.9 7.7 2.7 9.7 2.5 12c.5 1.3 3.9 7 9.5 7 1.3 0 2.5-.3 3.5-.8" />
    </> : <>
      <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>}
  </svg>;
}

export default function OwnerSetupPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("sivamultiservices143.erpbilling@gmail.com");
  const [setupToken, setSetupToken] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [showSetupSecret, setShowSetupSecret] = useState(false);
  const [captchaAction, setCaptchaAction] = useState<"owner_invite" | "owner_setup">("owner_invite");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function issueInvitation() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password/setup/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, setupSecret, captchaToken })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const missing = Array.isArray(data.missing)
          ? data.missing.filter((item: unknown) => typeof item === "string")
          : [];
        throw new Error([
          data.error || "Could not generate invitation.",
          ...(missing.length ? ["Missing configuration: " + missing.join(", ")] : [])
        ].join(" "));
      }
      setSetupToken(String(data.setupToken));
      setSetupSecret("");
      setCaptchaToken("");
      setCaptchaAction("owner_setup");
      setCaptchaKey(k => k + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate invitation.");
      setCaptchaToken("");
      setCaptchaKey(k => k + 1);
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await api({ fullName, email, setupToken, password, captchaToken });
      window.location.href = "/security";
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
      {!setupToken ? <>
        <label>Administrator setup key<div style={{display:"flex",gap:8,alignItems:"center"}}><input className="field" style={{flex:1,minWidth:0}} type={showSetupSecret?"text":"password"} value={setupSecret} onChange={e=>setSetupSecret(e.target.value)} minLength={32} maxLength={256} autoComplete="off" required disabled={busy}/><button type="button" className="secondary" onClick={()=>setShowSetupSecret(v=>!v)} aria-label={showSetupSecret?"Hide administrator setup key":"Show administrator setup key"} aria-pressed={showSetupSecret} title={showSetupSecret?"Hide setup key":"Show setup key"} disabled={busy} style={{width:44,minWidth:44,height:44,minHeight:44,padding:0,display:"inline-flex",alignItems:"center",justifyContent:"center"}}><EyeIcon visible={showSetupSecret}/></button></div></label>
        <Turnstile key={captchaKey} resetKey={captchaKey} action={captchaAction} onVerify={setCaptchaToken}/>
        <button type="button" className="action" disabled={busy||!captchaToken||!setupSecret||!email} onClick={issueInvitation}>{busy?"Generating…":"Generate 30-minute Owner Invitation"}</button>
      </> : <>
        <label>One-time invitation code<input className="field" type="text" value={setupToken} readOnly autoComplete="off"/></label>
        <p className="muted small">This invitation expires in 30 minutes and can be used once. Keep it private.</p>
        <Turnstile key={captchaKey} resetKey={captchaKey} action={captchaAction} onVerify={setCaptchaToken}/>
      </>}
      <label>Create password (12–128 characters: uppercase, lowercase, number and symbol)<div style={{display:"flex",gap:8,alignItems:"center"}}><input className="field" style={{flex:1,minWidth:0}} type={showPassword?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} minLength={12} maxLength={128} autoComplete="new-password" required disabled={busy}/><button type="button" className="secondary" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"} aria-pressed={showPassword} title={showPassword?"Hide password":"Show password"} disabled={busy} style={{width:44,minWidth:44,height:44,minHeight:44,padding:0,display:"inline-flex",alignItems:"center",justifyContent:"center"}}><EyeIcon visible={showPassword}/></button></div></label>
      <label>Confirm password<div style={{display:"flex",gap:8,alignItems:"center"}}><input className="field" style={{flex:1,minWidth:0}} type={showConfirmPassword?"text":"password"} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required disabled={busy}/><button type="button" className="secondary" onClick={()=>setShowConfirmPassword(v=>!v)} aria-label={showConfirmPassword?"Hide confirm password":"Show confirm password"} aria-pressed={showConfirmPassword} title={showConfirmPassword?"Hide password":"Show password"} disabled={busy} style={{width:44,minWidth:44,height:44,minHeight:44,padding:0,display:"inline-flex",alignItems:"center",justifyContent:"center"}}><EyeIcon visible={showConfirmPassword}/></button></div></label>
      <button className="action" disabled={busy||!setupToken||!captchaToken||password.length<12||password!==confirmPassword}>{busy?"Saving…":"Save Password & Create Owner Account"}</button>
    </form>
    {error&&<p className="error">{error}</p>}
    <p className="muted small">The administrator setup key is exchanged for a one-time invitation. The invitation expires after 30 minutes and is consumed atomically when the Owner account is created.</p>
    <p><Link href="/">Back to sign in</Link></p>
  </section></main>;
}
