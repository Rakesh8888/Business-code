"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";
type Business={id:string;name:string;slug:string;createdAt:string;bugReportCount:number;openBugCount:number};
type Report={id:string;tenantId:string;businessName:string;title:string;category:string;severity:string;status:string;appVersion:string|null;createdAt:string};
type Release={id:string;version:string;channel:string;title:string;businessName:string;publishedAt:string};
type Subscription={tenantId:string;businessName:string;slug:string;planKey:"basic"|"standard"|"premium"|null;status:"trial"|"active"|"past_due"|"suspended"|"expired"|null;startsAt:string|null;expiresAt:string|null;features:Record<string,boolean>|null;updatedAt:string|null};
type SubscriptionPayment={id:string;tenantId:string;businessName:string;planKey:string;amount:string|number;currency:string;paymentMethod:string;referenceNo:string;status:string;adminNote:string|null;createdAt:string};
const featureLabels:Record<string,string>={purchases:"Purchases",expenses:"Expenses",reports:"Reports",dues:"Dues",staff:"Staff",online_orders:"Online orders"};
const statuses=["new","triaged","in_progress","fixed","released","closed","reopened"];
const statusText:Record<string,string>={new:"New",triaged:"Triaged",in_progress:"In progress",fixed:"Fixed",released:"Released",closed:"Closed",reopened:"Reopened"};
async function api<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{...init,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...(init?.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed.");return d as T;}
export default function PlatformAdminPage(){
 const [businesses,setBusinesses]=useState<Business[]>([]),[reports,setReports]=useState<Report[]>([]),[releases,setReleases]=useState<Release[]>([]),[subscriptions,setSubscriptions]=useState<Subscription[]>([]),[subscriptionPayments,setSubscriptionPayments]=useState<SubscriptionPayment[]>([]);
 const [version,setVersion]=useState("1.0.0"),[title,setTitle]=useState(""),[notes,setNotes]=useState(""),[channel,setChannel]=useState("test");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[subscriptionUnavailable,setSubscriptionUnavailable]=useState(false);
 const refresh=useCallback(async()=>{setLoading(true);setError("");try{const me=await api<{user:{platformAdmin?:boolean}|null}>("/api/auth/me");if(!me.user?.platformAdmin)throw new Error("Platform Admin permission required.");const [d,sub,payments]=await Promise.all([api<{businesses:Business[];reports:Report[];releases:Release[]}>("/api/platform-admin/overview"),api<{subscriptions:Subscription[]}>("/api/platform-admin/subscriptions").catch(()=>null),api<{payments:SubscriptionPayment[]}>("/api/platform-admin/subscription-payments").catch(()=>null)]);setBusinesses(d.businesses);setReports(d.reports);setReleases(d.releases);setSubscriptions(sub?.subscriptions??[]);setSubscriptionPayments(payments?.payments??[]);setSubscriptionUnavailable(!sub||!payments);}catch(e){setError(e instanceof Error?e.message:"Could not load global dashboard.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void refresh();if("serviceWorker" in navigator){void navigator.serviceWorker.register("/platform-admin/sw.js",{scope:"/platform-admin/"}).catch(()=>undefined);}},[refresh]);
 async function reviewPayment(paymentId:string,status:"verified"|"rejected"){
  const note=status==="verified"?"Bank credit manually confirmed against company account statement.":"Reference/amount not confirmed.";
  if(status==="verified"&&!window.confirm("Confirm that this exact amount and UTR/reference are credited in the company current account? Only approve after checking the bank statement."))return;
  setBusy(true);setError("");setNotice("");
  try{await api("/api/platform-admin/subscription-payments",{method:"PATCH",body:JSON.stringify({paymentId,status,adminNote:note})});setNotice("Payment review saved.");await refresh();}
  catch(e){setError(e instanceof Error?e.message:"Could not review payment.");}
  finally{setBusy(false);}
 }
 async function updateSubscription(tenantId:string,patch:Record<string,unknown>){
  setBusy(true);setError("");setNotice("");
  try{await api("/api/platform-admin/subscriptions",{method:"PATCH",body:JSON.stringify({tenantId,...patch})});setNotice("Subscription and feature access updated.");await refresh();}
  catch(e){setError(e instanceof Error?e.message:"Could not update subscription.");}
  finally{setBusy(false);}
 }
 async function updateStatus(id:string,status:string){setBusy(true);setError("");setNotice("");try{await api("/api/platform-admin/bug-reports/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status})});setNotice("Bug report status updated.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Could not update report.");}finally{setBusy(false);}}
 async function publish(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{const d=await api<{publishedTo:number}>("/api/platform-admin/releases",{method:"POST",body:JSON.stringify({version,title,releaseNotes:notes,channel})});setNotice("Release notice published to "+d.publishedTo+" businesses.");setTitle("");setNotes("");await refresh();}catch(e){setError(e instanceof Error?e.message:"Could not publish release.");}finally{setBusy(false);}}
 return <main className="shell">
  <header className="top"><div><div className="brand">Siva Billing ERP</div><div className="muted">Global Platform Administration</div></div><div className="top-actions"><ThemeToggle/><BackButton fallbackHref="/admin"/><Link className="secondary" href="/admin">Shop Admin</Link><button className="secondary" type="button" onClick={()=>void refresh()} disabled={loading}>Refresh</button></div></header>
  {error&&<p className="alert" role="alert">{error}</p>}{notice&&<p className="success" role="status">{notice}</p>}
  <section className="grid">
   <article className="card"><div className="muted">Registered businesses</div><div className="metric">{businesses.length}</div></article>
   <article className="card"><div className="muted">Bug reports shown</div><div className="metric">{reports.length}</div></article>
   <article className="card"><div className="muted">Open bug reports</div><div className="metric">{reports.filter(r=>["new","reopened","triaged","in_progress"].includes(r.status)).length}</div></article>
  </section>
  <section className="card"><h2>All Businesses</h2><p className="muted small">Only business names and bug-report counts are shown. Customer, payment, sales and invoice records are not exposed here.</p>{loading?<p className="muted">Loading…</p>:businesses.length===0?<p className="muted">No businesses registered.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Business</th><th>Slug</th><th>Bug reports</th><th>Open</th><th>Registered</th></tr></thead><tbody>{businesses.map(b=><tr key={b.id}><td>{b.name}</td><td>{b.slug}</td><td>{b.bugReportCount}</td><td>{b.openBugCount}</td><td>{new Date(b.createdAt).toLocaleDateString("en-IN")}</td></tr>)}</tbody></table></div>}</section>
  <section className="card">
   <h2>Subscriptions & Remote Feature Access</h2>
   <p className="muted small">Platform Owner controls plan access. Shop-level feature switches cannot enable modules excluded by the assigned plan. Existing shops remain unchanged until a plan is assigned.</p>
   {loading?<p className="muted">Loading subscriptions…</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Business</th><th>Plan</th><th>Status</th><th>Expiry date</th><th>Feature entitlements</th></tr></thead><tbody>
    {subscriptions.map(s=><tr key={s.tenantId}>
     <td><b>{s.businessName}</b><div className="muted small">{s.slug}</div></td>
     <td><select className="field" value={s.planKey||""} disabled={busy} onChange={e=>void updateSubscription(s.tenantId,{planKey:e.target.value})}><option value="" disabled>Not assigned</option><option value="basic">Basic</option><option value="standard">Standard</option><option value="premium">Premium</option></select></td>
     <td><select className="field" value={s.status||""} disabled={busy} onChange={e=>void updateSubscription(s.tenantId,{status:e.target.value})}><option value="" disabled>Not assigned</option><option value="trial">Trial</option><option value="active">Active</option><option value="past_due">Past due</option><option value="suspended">Suspended</option><option value="expired">Expired</option></select></td>
     <td><input className="field" type="date" value={s.expiresAt?new Date(s.expiresAt).toISOString().slice(0,10):""} disabled={busy} onChange={e=>void updateSubscription(s.tenantId,{expiresOn:e.target.value||null})}/></td>
     <td><div className="stack">{Object.entries(featureLabels).map(([key,label])=><label className="small" key={key}><input type="checkbox" checked={s.features?.[key]===true} disabled={busy||!s.planKey} onChange={e=>void updateSubscription(s.tenantId,{featureKey:key,enabled:e.target.checked})}/> {label}</label>)}</div></td>
    </tr>)}
   </tbody></table></div>}
  </section>
  <section className="card">
   <h2>Subscription Payment Verification</h2>
   <p className="muted small">Manual reconciliation only. Check the credit in the company current account/bank statement before verifying. A submitted UTR or screenshot is not proof of payment. Pending records do not activate subscriptions.</p>
   {subscriptionPayments.length===0?<p className="muted">No subscription payment records.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Business</th><th>Plan</th><th>Amount</th><th>Method</th><th>UTR / Reference</th><th>Submitted</th><th>Status / Action</th></tr></thead><tbody>
    {subscriptionPayments.map(p=><tr key={p.id}><td>{p.businessName}</td><td>{p.planKey.toUpperCase()}</td><td>{new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(p.amount))}</td><td>{p.paymentMethod==="upi"?"UPI":"Bank transfer"}</td><td>{p.referenceNo}</td><td>{new Date(p.createdAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</td><td>{p.status==="pending"?<div className="top-actions"><button className="action" type="button" disabled={busy} onClick={()=>void reviewPayment(p.id,"verified")}>Verify credit</button><button className="secondary" type="button" disabled={busy} onClick={()=>void reviewPayment(p.id,"rejected")}>Reject</button></div>:p.status.toUpperCase()}</td></tr>)}
   </tbody></table></div>}
  </section>
  <section className="card"><h2>Global Bug Reports</h2><p className="muted small">Titles and status only; do not enter customer details or secrets in bug reports.</p>{reports.length===0?<p className="muted">No bug reports found.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Business</th><th>Issue</th><th>Severity</th><th>Created</th><th>Status</th></tr></thead><tbody>{reports.map(r=><tr key={r.id}><td>{r.businessName}</td><td><b>{r.title}</b><div className="muted small">{r.category}</div></td><td>{r.severity}</td><td>{new Date(r.createdAt).toLocaleString("en-IN")}</td><td><select className="field" value={r.status} disabled={busy} onChange={e=>void updateStatus(r.id,e.target.value)}>{statuses.map(s=><option key={s} value={s}>{statusText[s]}</option>)}</select></td></tr>)}</tbody></table></div>}</section>
  <section className="card"><h2>Broadcast Release Notice</h2><p className="muted small">Publishes a notice to every registered business. It does not deploy code or publish an Android app.</p><form className="stack" onSubmit={publish}><div className="form-grid"><label>Version<input className="field" value={version} onChange={e=>setVersion(e.target.value)} required/></label><label>Channel<select className="field" value={channel} onChange={e=>setChannel(e.target.value)}><option value="test">Test</option><option value="stable">Stable</option></select></label></div><label>Release title<input className="field" value={title} onChange={e=>setTitle(e.target.value)} minLength={3} maxLength={160} required/></label><label>Release notes<textarea className="field" value={notes} onChange={e=>setNotes(e.target.value)} rows={4} minLength={5} maxLength={4000} required/></label><button className="action" disabled={busy}>{busy?"Publishing…":"Broadcast to all businesses"}</button></form></section>
  <section className="card"><h2>Recent Release Notices</h2>{releases.length===0?<p className="muted">No release notices yet.</p>:<div className="audit-list">{releases.map(r=><article className="audit-entry" key={r.id}><div className="audit-entry-main"><b>{r.title} · {r.version}</b><div className="muted small">{r.businessName} · {r.channel.toUpperCase()} · {new Date(r.publishedAt).toLocaleString("en-IN")}</div></div></article>)}</div>}</section>
 </main>;
}
