"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type StaffRecord = {
  id: string; fullName: string; email: string; phone: string | null;
  phoneVerifiedAt: string | null; role: string; active: boolean;
  employeeCode: string | null; branchCode: string | null;
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init, credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) throw new Error("Your Owner/Admin session is missing or expired. Sign in again, then reopen Staff Management.");
    throw new Error(data.error || "Request failed.");
  }
  return data as T;
}

export default function StaffManagementPage() {
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("cashier");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadStaff = useCallback(async () => {
    const data = await requestJson<{ staff: StaffRecord[] }>("/api/staff");
    setStaff(data.staff);
  }, []);

  useEffect(() => {
    let active = true;
    requestJson<{ staff: StaffRecord[] }>("/api/staff")
      .then(data => { if (active) setStaff(data.staff); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not load staff."); });
    return () => { active = false; };
  }, []);

  const sendOtp = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      await requestJson("/api/staff/phone/otp/request", {
        method: "POST", body: JSON.stringify({ phone: phone.trim() })
      });
      setOtpSent(true); setPhoneVerified(false);
      setMessage("SMS OTP sent. It expires in 5 minutes.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP.");
    } finally { setBusy(false); }
  };

  const verifyOtp = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      await requestJson("/api/staff/phone/otp/verify", {
        method: "POST", body: JSON.stringify({ phone: phone.trim(), code: code.trim() })
      });
      setPhoneVerified(true);
      setMessage("Mobile number verified. Create the Admin account within 5 minutes.");
    } catch (err) {
      setPhoneVerified(false);
      setError(err instanceof Error ? err.message : "Could not verify OTP.");
    } finally { setBusy(false); }
  };

  const createStaff = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      await requestJson("/api/staff", {
        method: "POST",
        body: JSON.stringify({ fullName, email, phone: phone.trim(), role, password })
      });
      setFullName(""); setEmail(""); setPhone(""); setPassword(""); setCode("");
      setRole("cashier"); setOtpSent(false); setPhoneVerified(false);
      setMessage("Staff account created successfully.");
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create staff account.");
    } finally { setBusy(false); }
  };

  const changePhone = (value: string) => {
    setPhone(value); setCode(""); setOtpSent(false); setPhoneVerified(false);
    setMessage(""); setError("");
  };

  return <main className="shell">
    <header className="top">
      <div><div className="brand">Staff Management</div><p className="muted">Create and review staff accounts · Admin access requires SMS-verified mobile.</p></div>
      <div className="top-actions"><ThemeToggle /><BackButton fallbackHref="/admin" /><Link className="secondary" href="/admin">Admin Dashboard</Link><Link className="secondary" href="/admin/staff-reports">Cashier Reports</Link></div>
    </header>

    <section className="card">
      <h1>Create staff account</h1>
      <p className="muted small">Cashier/Manager: email + password login. Admin: registered mobile + SMS OTP login; verify the mobile number before creating the account.</p>
      <form onSubmit={createStaff}>
        <div className="form-grid">
          <label>Full name<input className="field" required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} /></label>
          <label>Email address<input className="field" type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
          <label>Role<select className="field" value={role} onChange={e => { setRole(e.target.value); setPhoneVerified(false); setOtpSent(false); setCode(""); }}>
            <option value="cashier">Cashier</option><option value="manager">Manager</option><option value="admin">Admin</option>
          </select></label>
          <label>Mobile number (country code)<input className="field" type="tel" placeholder="+919876543210" value={phone} onChange={e => changePhone(e.target.value)} /></label>
          <label>Password<div style={{ position: "relative" }}><input className="field" type={showPassword ? "text" : "password"} required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" style={{ paddingRight: "3.25rem" }} /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"} style={{ position: "absolute", right: "0.75rem", top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", color: "var(--muted, #9ca3af)", padding: "0.35rem", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{showPassword ? <><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A11.4 11.4 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.1-2.2 3.1" /><path d="M6.2 6.2C3.9 7.6 2.7 9.6 2.5 12c.5 1.2 2.1 3.7 5.1 5.2A10.5 10.5 0 0 0 12 18c.8 0 1.6-.1 2.3-.3" /></> : <><path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></>}</svg></button></div></label>
        </div>

        {role === "admin" && <div className="card">
          <h2>Verify Admin mobile number</h2>
          <div className="audit-toolbar">
            <button className="secondary" type="button" disabled={busy || !phone.trim()} onClick={() => void sendOtp()}>Send SMS OTP</button>
            {otpSent && <span className="muted small">OTP valid for 5 minutes</span>}
          </div>
          {otpSent && <div className="form-grid">
            <label>6-digit OTP<input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
            <div><button className="secondary" type="button" disabled={busy || code.length !== 6} onClick={() => void verifyOtp()}>Verify mobile</button></div>
          </div>}
          {phoneVerified && <p className="success" role="status">Mobile verified for this account creation.</p>}
        </div>}

        {error && <p className="alert" role="alert">{error}{error.includes("session is missing or expired") && <> <Link href="/login" style={{ textDecoration: "underline", fontWeight: 700 }}>Sign in</Link></>}</p>}
        {message && <p className="success" role="status">{message}</p>}
        <button className="action" type="submit" disabled={busy || (role === "admin" && !phoneVerified)}>{busy ? "Please wait…" : "Create staff account"}</button>
      </form>
    </section>

    <section className="card">
      <div className="audit-toolbar"><div><h2>Existing staff</h2><p className="muted small">{staff.length} account(s) · latest 200</p></div><button className="secondary" type="button" disabled={busy} onClick={() => void loadStaff()}>Refresh</button></div>
      {staff.length === 0 ? <p className="muted">No staff accounts found.</p> : <div className="table-wrap"><table className="table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Mobile</th><th>Branch</th><th>Status</th></tr></thead>
        <tbody>{staff.map(item => <tr key={item.id}><td>{item.fullName}<div className="muted small">{item.employeeCode || ""}</div></td><td>{item.email}</td><td>{item.role}</td><td>{item.phone || "—"}{item.role === "admin" && <div className="muted small">{item.phoneVerifiedAt ? "Verified" : "Not verified"}</div>}</td><td>{item.branchCode || "—"}</td><td>{item.active ? "Active" : "Inactive"}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
