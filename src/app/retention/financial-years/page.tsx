"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type FY = { id:string; financial_year:string; start_date:string; end_date:string; annual_return_due_date:string; due_date_basis:string; due_date_reference:string; confirmed_by:string|null; notes:string|null };
type ReportRow = { financial_year:string; record_type:string; total_records:number; missing_document_date_records:number; date_outside_configured_fy:number; annual_return_due_date:string|null; ordinary_retention_deadline:string|null };
type ReportData = { financialYears:FY[]; report:ReportRow[]; deadlineRule:string; deletionEnabled:boolean; note:string };
async function api<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{...init,credentials:"same-origin",headers:{"Content-Type":"application/json",...(init?.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed");return d as T;}
const currentFYStart=()=>{const now=new Date();const y=now.getFullYear()-(now.getMonth()<3?1:0);return y+"-04-01";};
const endFromStart=(v:string)=>{if(!/^\d{4}-04-01$/.test(v))return "";return (Number(v.slice(0,4))+1)+"-03-31";};
export default function FinancialYearsPage(){
 const [startDate,setStartDate]=useState(currentFYStart());
 const [annualReturnDueDate,setAnnualReturnDueDate]=useState("");
 const [dueDateBasis,setDueDateBasis]=useState("official_notification");
 const [dueDateReference,setDueDateReference]=useState("");
 const [confirmedBy,setConfirmedBy]=useState("");
 const [notes,setNotes]=useState("");
 const [data,setData]=useState<ReportData|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{const d=await api<ReportData>("/api/retention/financial-years/report");setData(d);},[]);
 useEffect(()=>{load().catch(e=>setError(e.message));},[load]);
 async function save(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{
  const d=await api<{financialYear:FY}>("/api/retention/financial-years",{method:"POST",body:JSON.stringify({startDate,endDate:endFromStart(startDate),annualReturnDueDate,dueDateBasis,dueDateReference,confirmedBy,notes})});
  setNotice("Financial year "+d.financialYear.financial_year+" saved.");setAnnualReturnDueDate("");setDueDateReference("");setConfirmedBy("");setNotes("");await load();
 }catch(e){setError(e instanceof Error?e.message:"Could not save financial year.");}finally{setBusy(false);}}
 return <main className="shell">
  <header className="top"><div><div className="brand">Siva Billing ERP</div><div className="muted">GST Financial Year Mapping</div></div><a className="secondary" href="/retention">Back to Retention</a></header>
  <section className="card"><p className="eyebrow">GST COMPLIANCE</p><h1>Financial Year & Retention Mapping</h1><p className="muted">Set each GST financial year and its applicable annual-return due date. The app calculates the ordinary 72-month date from the due date. This is a tracking calculation, not legal certification.</p></section>
  {error&&<div className="alert" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
  <section className="card"><h2>Add GST Financial Year</h2><form className="form-grid" onSubmit={save}>
   <label>Financial year starts<input className="field" type="date" value={startDate} onChange={e=>setStartDate(e.target.value)} required/></label>
   <label>Financial year ends<input className="field" type="date" value={endFromStart(startDate)} readOnly/></label>
   <label>Annual Return due date (GSTR-9, as applicable)<input className="field" type="date" value={annualReturnDueDate} onChange={e=>setAnnualReturnDueDate(e.target.value)} required/></label>
   <label>Due-date basis<select className="field" value={dueDateBasis} onChange={e=>setDueDateBasis(e.target.value)}><option value="official_notification">Official notification / extension</option><option value="standard_due_date">Standard due date</option><option value="ca_confirmed">Confirmed by CA</option><option value="other">Other documented source</option></select></label>
   {dueDateBasis==="ca_confirmed"&&<label>CA name<input className="field" value={confirmedBy} onChange={e=>setConfirmedBy(e.target.value)} maxLength={160} required/></label>}
   <label>Source / notification / reference<input className="field" value={dueDateReference} onChange={e=>setDueDateReference(e.target.value)} maxLength={500} placeholder="Notification number, official URL or CA working-paper reference" required/></label>
   <label>Notes (optional)<textarea className="field" value={notes} onChange={e=>setNotes(e.target.value)} maxLength={1000}/></label>
   <button className="action" disabled={busy}>{busy?"Saving…":"Save Financial Year"}</button>
  </form><p className="muted small">Do not guess the due date. GST annual-return deadlines may be extended or vary by taxpayer category. Enter the source applicable to this business and year.</p></section>
  <section className="card"><h2>Configured Financial Years</h2>{!data?<p className="muted">Loading…</p>:data.financialYears.length===0?<p className="muted">No financial years configured.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>FY</th><th>Period</th><th>Annual return due</th><th>Basis</th><th>Reference</th></tr></thead><tbody>{data.financialYears.map(f=><tr key={f.id}><td>{f.financial_year}</td><td>{String(f.start_date).slice(0,10)} – {String(f.end_date).slice(0,10)}</td><td>{String(f.annual_return_due_date).slice(0,10)}</td><td>{f.due_date_basis.replaceAll("_"," ")}</td><td>{f.due_date_reference}{f.confirmed_by?" · CA: "+f.confirmed_by:""}</td></tr>)}</tbody></table></div>}</section>
  <section className="card"><h2>Transaction-to-FY Coverage Report</h2><p className="muted small">Sales, purchase and their line/payment/refund records inherit the parent document date. Expenses use the recorded expense date. Legacy sales/purchases with no document date remain unmapped; the system does not infer their date from record creation.</p>{!data?<p className="muted">Loading report…</p>:<div className="table-wrap"><table className="table"><thead><tr><th>FY</th><th>Record type</th><th>Records</th><th>Missing date</th><th>Outside FY setup</th><th>Annual due</th><th>72-month date</th></tr></thead><tbody>{data.report.map((r,i)=><tr key={r.financial_year+"-"+r.record_type+"-"+i}><td>{r.financial_year}</td><td>{r.record_type.replaceAll("_"," ")}</td><td>{r.total_records}</td><td>{r.missing_document_date_records}</td><td>{r.date_outside_configured_fy}</td><td>{r.annual_return_due_date?String(r.annual_return_due_date).slice(0,10):"—"}</td><td>{r.ordinary_retention_deadline?String(r.ordinary_retention_deadline).slice(0,10):"—"}</td></tr>)}</tbody></table></div>}</section>
  <section className="card"><h2>Important safeguards</h2><ul><li>Existing legacy sales/purchases are not automatically assigned to a financial year.</li><li>New sales and purchases now capture a document date; expenses capture the expense date.</li><li>Sale items, payments and refunds inherit the parent invoice date; purchase items inherit the purchase date.</li><li>Overlapping financial-year periods are rejected.</li><li>Only Owner/Admin can configure or view this register.</li><li>No automatic deletion is enabled. Appeals, investigations, legal holds, extensions and other statutory rules need separate review.</li></ul><p className="muted small">{data?.note}</p></section>
 </main>;
}
