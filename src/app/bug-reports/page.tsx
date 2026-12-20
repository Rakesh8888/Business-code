"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type Report = { id: string; title: string; description?: string; category: string; severity: string; status: string; appVersion?: string | null; createdAt: string };
const statusLabel: Record<string,string> = { new:"New", triaged:"Triaged", in_progress:"In progress", fixed:"Fixed", released:"Released", closed:"Closed", reopened:"Reopened" };
async function api<T>(url:string, init?:RequestInit):Promise<T> {
  const response = await fetch(url,{...init,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...(init?.headers||{})}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||"Request failed.");
  return data as T;
}
export default function BugReportsPage() {
  const [reports,setReports]=useState<Report[]>([]);
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [category,setCategory]=useState("other");
  const [severity,setSeverity]=useState("normal");
  const [admin,setAdmin]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const refresh=useCallback(async()=>{
    setLoading(true);
    try {
      const [data,me]=await Promise.all([api<{reports:Report[]}>("/api/bug-reports"),api<{user:{role:string}|null}>("/api/auth/me")]);
      setReports(data.reports);
      setAdmin(!!me.user&&["owner","admin"].includes(me.user.role));
    } catch(e) { setError(e instanceof Error?e.message:"Could not load reports."); }
    finally { setLoading(false); }
  },[]);
  useEffect(()=>{void refresh();},[refresh]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      await api("/api/bug-reports",{method:"POST",body:JSON.stringify({title,description,category,severity,appVersion:"web",pagePath:window.location.pathname})});
      setTitle("");setDescription("");setCategory("other");setSeverity("normal");
      setNotice("Bug report submitted. You can track its status below.");await refresh();
    } catch(e) { setError(e instanceof Error?e.message:"Could not submit report."); }
    finally { setBusy(false); }
  }
  async function updateStatus(id:string,status:string){
    setBusy(true);setError("");setNotice("");
    try { await api("/api/bug-reports/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status})});setNotice("Bug report status updated.");await refresh(); }
    catch(e) { setError(e instanceof Error?e.message:"Could not update status."); }
    finally { setBusy(false); }
  }
  return <main className="shell">
    <header className="top"><div><div className="brand">Siva Billing ERP</div><div className="muted">Support & Updates</div></div><div className="top-actions"><ThemeToggle/><BackButton fallbackHref={admin?"/admin":"/"}/><Link className="secondary" href={admin?"/admin":"/"}>{admin?"Admin Dashboard":"ERP"}</Link><Link className="secondary" href="/releases">Releases</Link></div></header>
    <section className="card"><h1>Report a Bug</h1><p className="muted small">Do not include passwords, OTPs, API keys, payment details, or customer personal data.</p>
      {error&&<p className="alert" role="alert">{error}</p>}{notice&&<p className="settings-notice" role="status">{notice}</p>}
      <form onSubmit={submit} className="stack">
        <label>Short title<input className="field" minLength={5} maxLength={160} required value={title} onChange={e=>setTitle(e.target.value)}/></label>
        <label>What happened?<textarea className="field" minLength={10} maxLength={5000} required rows={5} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <div className="form-grid"><label>Category<select className="field" value={category} onChange={e=>setCategory(e.target.value)}><option value="billing">Billing</option><option value="inventory">Inventory</option><option value="cashier">Cashier</option><option value="login">Login</option><option value="reports">Reports</option><option value="other">Other</option></select></label>
        <label>Severity<select className="field" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option></select></label></div>
        <button className="action" type="submit" disabled={busy}>{busy?"Submitting…":"Submit Bug Report"}</button>
      </form>
    </section>
    <section className="card"><div className="audit-toolbar"><h2>{admin?"Tenant Bug Reports":"My Bug Reports"}</h2><button className="secondary" type="button" onClick={()=>void refresh()} disabled={loading}>Refresh</button></div>
      {loading?<p className="muted">Loading…</p>:reports.length===0?<p className="muted">No bug reports submitted yet.</p>:<div className="audit-list">{reports.map(item=><article className="audit-entry" key={item.id}><div className="audit-entry-main"><b>{item.title}</b><div className="muted small">{item.category} · {item.severity} · {new Date(item.createdAt).toLocaleString("en-IN")}</div>{item.description&&<p className="small">{item.description}</p>}{item.appVersion&&<span className="muted small">Version: {item.appVersion}</span>}</div>{admin?<label className="small">Status<select className="field" value={item.status} disabled={busy} onChange={e=>void updateStatus(item.id,e.target.value)}>{Object.entries(statusLabel).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>:<span className="history-state">{statusLabel[item.status]||item.status}</span>}</article>)}</div>}
    </section>
  </main>;
}
