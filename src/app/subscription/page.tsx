"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { ThemeToggle } from "@/components/ThemeProvider";

type Payment = { id:string; planKey:string; amount:string|number; paymentMethod:string; referenceNo:string; status:string; adminNote:string|null; createdAt:string; verifiedAt:string|null };
type Subscription = { planKey:string; status:string; startsAt:string; expiresAt:string|null; features:Record<string,boolean> };
async function api<T>(url:string,init?:RequestInit):Promise<T>{
 const r=await fetch(url,{...init,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...(init?.headers||{})}});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.error||"Request failed.");
 return d as T;
}
const money=(v:number|string)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(v)||0);
export default function SubscriptionPage(){
 const [subscription,setSubscription]=useState<Subscription|null>(null),[payments,setPayments]=useState<Payment[]>([]);
 const [planKey,setPlanKey]=useState("basic"),[amount,setAmount]=useState(""),[paymentMethod,setPaymentMethod]=useState("upi"),[referenceNo,setReferenceNo]=useState("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{const d=await api<{subscription:Subscription|null;payments:Payment[]}>("/api/subscription/payments");setSubscription(d.subscription);setPayments(d.payments);}
  catch(e){setError(e instanceof Error?e.message:"Could not load subscription details.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   const d=await api<{message:string}>("/api/subscription/payments",{method:"POST",body:JSON.stringify({planKey,amount:Number(amount),paymentMethod,referenceNo})});
   setNotice(d.message);setAmount("");setReferenceNo("");await refresh();
  }catch(e){setError(e instanceof Error?e.message:"Could not submit payment record.");}
  finally{setBusy(false);}
 }
 return <main className="shell">
  <header className="top"><div><div className="brand">Siva Billing ERP</div><div className="muted">Subscription & Payments</div></div><div className="top-actions"><ThemeToggle/><BackButton fallbackHref="/admin"/><Link className="secondary" href="/admin">Shop Admin</Link></div></header>
  {error&&<p className="alert" role="alert">{error}</p>}{notice&&<p className="success" role="status">{notice}</p>}
  <section className="card"><h2>Current subscription</h2>{loading?<p className="muted">Loading…</p>:!subscription?<p className="muted">No plan has been assigned yet. Contact the platform administrator for plan and payment instructions.</p>:<div className="stack"><div className="item-row"><span>Plan</span><b>{subscription.planKey.toUpperCase()}</b></div><div className="item-row"><span>Status</span><b>{subscription.status.toUpperCase()}</b></div><div className="item-row"><span>Expiry</span><b>{subscription.expiresAt?new Date(subscription.expiresAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"}):"No expiry set"}</b></div></div>}</section>
  <section className="card"><h2>Submit payment reference</h2>
   <p className="muted small">First obtain the official company current-account/UPI payment details from the platform administrator. This form only records a payment you have already made. Never enter a UPI PIN, card number, CVV or banking password. A UTR/reference alone does not activate your plan; access remains pending until the credit is manually confirmed.</p>
   <form className="stack" onSubmit={submit}>
    <label>Plan<select className="field" value={planKey} onChange={e=>setPlanKey(e.target.value)}><option value="basic">Basic</option><option value="standard">Standard</option><option value="premium">Premium</option></select></label>
    <label>Amount transferred (₹)<input className="field" type="number" min="0.01" max="10000000" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label>
    <label>Payment method<select className="field" value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option></select></label>
    <label>UTR / bank reference number<input className="field" value={referenceNo} onChange={e=>setReferenceNo(e.target.value.toUpperCase())} minLength={6} maxLength={80} pattern="[A-Za-z0-9-]{6,80}" required/></label>
    <button className="action" disabled={busy}>{busy?"Submitting…":"Submit for manual verification"}</button>
   </form>
  </section>
  <section className="card"><h2>Payment history</h2>{loading?<p className="muted">Loading…</p>:payments.length===0?<p className="muted">No payment records yet.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th></tr></thead><tbody>{payments.map(p=><tr key={p.id}><td>{new Date(p.createdAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</td><td>{p.planKey.toUpperCase()}</td><td>{money(p.amount)}</td><td>{p.paymentMethod==="upi"?"UPI":"Bank transfer"}</td><td>{p.referenceNo}</td><td>{p.status.toUpperCase()}{p.adminNote&&<div className="muted small">{p.adminNote}</div>}</td></tr>)}</tbody></table></div>}</section>
 </main>;
}
