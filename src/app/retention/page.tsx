"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Hold = { id:string; case_reference:string; authority:string; description:string; status:string; annual_return_due_date:string; ordinary_deadline:string; final_disposal_date:string|null; extended_deadline:string|null; scoped_record_count:number };
type Cost = { id:string; hold_id:string|null; case_reference:string|null; period_start:string; period_end:string; storage_tier:string; provider:string; bytes_stored:string|number; amount:string|number; currency:string; cost_basis:string; invoice_reference:string|null; notes:string|null };
type CAReview = { id:string; hold_id:string; case_reference:string; ca_name:string; ca_registration_number:string; review_status:string; review_notes:string; reviewed_at:string; recorded_by_email:string };
type Data = { holds:Hold[]; costs:Cost[]; totals:Array<{cost_scope:string;cost_basis:string;currency:string;total:string|number}>; caReviews:CAReview[] };
type SearchRecord = { id:string; label:string; amount:string|number; record_date:string };
type Coverage = { summary:Array<{recordType:string;totalRecords:number;activeHeldRecords:number;notCoveredByActiveHold:number}>; totalRecords:number; activeHeldRecords:number; deadlineBasis:string; deletionEnabled:boolean; note:string };
async function api<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{...init,credentials:"same-origin",headers:{"Content-Type":"application/json",...(init?.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed");return d as T;}
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
const money=(amount:number,currency:string)=>currency+" "+new Intl.NumberFormat("en-IN",{maximumFractionDigits:2}).format(amount||0);
export default function RetentionPage(){
 const [data,setData]=useState<Data>({holds:[],costs:[],totals:[],caReviews:[]});
 const [coverage,setCoverage]=useState<Coverage|null>(null);
 const [caReview,setCaReview]=useState({holdId:"",caName:"",caRegistrationNumber:"",reviewStatus:"approved",reviewNotes:""});
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [hold,setHold]=useState({caseReference:"",authority:"",description:"",annualReturnDueDate:"",records:""});
 const [cost,setCost]=useState({holdId:"",periodStart:today(),periodEnd:today(),storageTier:"archive",provider:"",bytesStored:"0",amount:"",currency:"INR",costBasis:"actual_invoice",invoiceReference:"",notes:""});
 const [disposal,setDisposal]=useState<Record<string,string>>({});
 const [searchType,setSearchType]=useState("sales"),[searchQuery,setSearchQuery]=useState(""),[searchResults,setSearchResults]=useState<SearchRecord[]>([]),[searchLoading,setSearchLoading]=useState(false),[searchPerformed,setSearchPerformed]=useState(false);
 const [release,setRelease]=useState<Record<string,string>>({});
 const [confirmRelease,setConfirmRelease]=useState<Record<string,boolean>>({});
 const load=useCallback(async()=>{const [d,c]=await Promise.all([api<Data>("/api/retention"),api<Coverage>("/api/retention/coverage")]);setData(d);setCoverage(c);},[]);
 useEffect(()=>{load().catch(e=>setError(e.message)).finally(()=>setLoading(false));},[load]);
 async function searchScopedRecords(){setError("");setSearchLoading(true);setSearchPerformed(true);try{const params=new URLSearchParams({recordType:searchType,q:searchQuery});const d=await api<{records:SearchRecord[]}>(`/api/retention?${params.toString()}`);setSearchResults(d.records||[]);}catch(e){setError(e instanceof Error?e.message:"Record search failed.");}finally{setSearchLoading(false);}}
 function addScopedRecord(record:SearchRecord){const safeLabel=record.label.replace(/[|\\r\\n]/g," ").slice(0,100);const line=`${searchType} | ${record.id} | ${safeLabel}`;const existing=hold.records.split("\n").map(x=>x.trim());if(existing.includes(line)||existing.some(x=>x.startsWith(`${searchType} | ${record.id} |`))){setNotice("This record is already in the scope list.");return;}setHold(v=>({...v,records:[v.records.trim(),line].filter(Boolean).join("\n")}));setNotice("Record added to the legal-hold scope.");}
 async function createHold(e:FormEvent){e.preventDefault();setError("");setBusy(true);try{
   const records=hold.records.split("\n").map(line=>line.trim()).filter(Boolean).map(line=>{const [recordType,recordId,category]=line.split("|").map(x=>x.trim());return {recordType,recordId,category};});
   await api("/api/retention",{method:"POST",body:JSON.stringify({type:"hold",...hold,records})});
   setHold({caseReference:"",authority:"",description:"",annualReturnDueDate:"",records:""});setNotice("Legal hold created. Only the listed records are in scope.");await load();
 }catch(e){setError(e instanceof Error?e.message:"Could not create legal hold.");}finally{setBusy(false);}}
 async function submitCAReview(e:FormEvent){e.preventDefault();setError("");setBusy(true);try{
   await api("/api/retention",{method:"POST",body:JSON.stringify({type:"ca_review",...caReview})});
   setCaReview(v=>({...v,caName:"",caRegistrationNumber:"",reviewNotes:""}));setNotice("CA review evidence recorded. It is append-only and does not independently verify the CA identity.");await load();
 }catch(e){setError(e instanceof Error?e.message:"Could not record CA review.");}finally{setBusy(false);}}
 async function createCost(e:FormEvent){e.preventDefault();setError("");setBusy(true);try{
   await api("/api/retention",{method:"POST",body:JSON.stringify({type:"cost",...cost,holdId:cost.holdId||null,bytesStored:Number(cost.bytesStored),amount:Number(cost.amount)})});
   setCost(v=>({...v,amount:"",invoiceReference:"",notes:""}));setNotice("Storage cost recorded.");await load();
 }catch(e){setError(e instanceof Error?e.message:"Could not record storage cost.");}finally{setBusy(false);}}
 async function saveDisposal(holdId:string){setError("");setBusy(true);try{await api("/api/retention",{method:"PATCH",body:JSON.stringify({action:"final_disposal",holdId,finalDisposalDate:disposal[holdId]})});setNotice("Final disposal date saved. Extended deadline calculated.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not save final disposal date.");}finally{setBusy(false);}}
 async function releaseHold(holdId:string){setError("");setBusy(true);try{await api("/api/retention",{method:"PATCH",body:JSON.stringify({action:"release",holdId,confirmNoOtherHolds:confirmRelease[holdId]===true,reason:release[holdId]})});setNotice("Legal hold released and audit event recorded.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not release legal hold.");}finally{setBusy(false);}}
 function exportCosts(){
  const rows=[["Period start","Period end","Case reference","Storage tier","Provider","Bytes stored","Amount","Currency","Cost basis","Invoice reference","Notes"]];
  for(const item of data.costs) rows.push([String(item.period_start).slice(0,10),String(item.period_end).slice(0,10),item.case_reference||"General",item.storage_tier,item.provider,String(item.bytes_stored),String(item.amount),item.currency,item.cost_basis,item.invoice_reference||"",item.notes||""]);
  const csv=rows.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="siva-retention-storage-costs.csv";link.click();URL.revokeObjectURL(url);
 }
 return <main className="shell">
  <header className="top"><div><div className="brand">Siva Billing ERP</div><div className="muted">Legal Hold & Extended Storage Cost Manager</div></div><div className="row" style={{display:"flex",gap:8,flexWrap:"wrap"}}><a className="secondary" href="/retention/financial-years">GST Financial Year Mapping</a><a className="secondary" href="/">Back to Dashboard</a></div></header>
  <section className="card"><p className="eyebrow">COMPLIANCE</p><h1>Retention & Storage Costs</h1><p className="muted">Track ordinary retention dates, case-specific legal holds and the extra cost of preserving records. This is a management and accounting report, not government reimbursement or an automatic tax deduction.</p></section>
  {error&&<div className="alert" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
  <section className="card"><h2>Retention Coverage Inventory (Read-only)</h2><p className="muted small">Counts across the seven GST-related record tables currently supported by legal holds. “Not covered” means no active legal hold is linked; it does not mean the record is overdue or safe to delete.</p>{!coverage?<p className="muted">Coverage inventory unavailable.</p>:<><div className="row" style={{display:"flex",gap:24,flexWrap:"wrap"}}><p><b>{coverage.totalRecords.toLocaleString("en-IN")}</b><br/><span className="muted small">Total records</span></p><p><b>{coverage.activeHeldRecords.toLocaleString("en-IN")}</b><br/><span className="muted small">Under active legal hold</span></p><p><b>{(coverage.totalRecords-coverage.activeHeldRecords).toLocaleString("en-IN")}</b><br/><span className="muted small">Not linked to active hold</span></p></div><div className="table-wrap"><table className="table"><thead><tr><th>Record table</th><th>Total</th><th>Active hold</th><th>Not covered</th></tr></thead><tbody>{coverage.summary.map(row=><tr key={row.recordType}><td>{row.recordType.replace("_"," ")}</td><td>{row.totalRecords.toLocaleString("en-IN")}</td><td>{row.activeHeldRecords.toLocaleString("en-IN")}</td><td>{row.notCoveredByActiveHold.toLocaleString("en-IN")}</td></tr>)}</tbody></table></div><div className="alert" role="note"><b>Retention deadline not yet calculable:</b> {coverage.note} The system does not enable automatic deletion.</div></>}</section>
  <section className="card"><h2>Create Legal Hold</h2><p className="muted small">Add only records connected to the appeal, proceeding or investigation. Search and select the exact records below; only those selected records will be placed on hold. Do not place the whole business database on hold by default.</p>
   <form className="form-grid" onSubmit={createHold}>
    <label>Case / reference number<input className="field" maxLength={120} value={hold.caseReference} onChange={e=>setHold(v=>({...v,caseReference:e.target.value}))} required/></label>
    <label>Authority / forum<input className="field" maxLength={160} placeholder="GST department / Appellate Authority / Tribunal / Court" value={hold.authority} onChange={e=>setHold(v=>({...v,authority:e.target.value}))} required/></label>
    <label>Scope / reason<textarea className="field" maxLength={1000} value={hold.description} onChange={e=>setHold(v=>({...v,description:e.target.value}))} required/></label>
    <label>Annual return due date (GST)<input className="field" type="date" value={hold.annualReturnDueDate} onChange={e=>setHold(v=>({...v,annualReturnDueDate:e.target.value}))} required/></label>
    <div className="field-group"><label>Find records to add to this legal hold</label><div className="form-grid">
      <label>Record type<select className="field" value={searchType} onChange={e=>{setSearchType(e.target.value);setSearchResults([]);setSearchPerformed(false);}}><option value="sales">Sales invoices</option><option value="purchases">Purchases</option><option value="expenses">Expenses</option><option value="sale_items">Sales line items</option><option value="purchase_items">Purchase line items</option><option value="sale_payments">Sale payments</option><option value="sale_refunds">Sale refunds</option></select></label>
      <label>Search invoice / reference / description<input className="field" value={searchQuery} onChange={e=>{setSearchQuery(e.target.value);setSearchResults([]);setSearchPerformed(false);}} placeholder="Enter at least 2 characters" maxLength={100}/></label>
      <button type="button" className="secondary" disabled={searchLoading||searchQuery.trim().length<2} onClick={searchScopedRecords}>{searchLoading?"Searching…":"Search records"}</button>
    </div>
    {searchResults.length>0&&<div className="table-wrap"><table className="table"><thead><tr><th>Record</th><th>Date</th><th>Amount</th><th>Add</th></tr></thead><tbody>{searchResults.map(record=><tr key={record.id}><td>{record.label}</td><td>{String(record.record_date).slice(0,10)}</td><td>{money(Number(record.amount||0),"INR")}</td><td><button type="button" className="secondary" onClick={()=>addScopedRecord(record)}>Add</button></td></tr>)}</tbody></table></div>}
    {searchPerformed&&searchResults.length===0&&!searchLoading&&<p className="muted small">No matching records found. Search results are limited to 30 records.</p>}
    </div>
    <label>Selected records <span className="muted small">(automatically added: table name | record UUID | category)</span><textarea className="field" rows={5} value={hold.records} onChange={e=>setHold(v=>({...v,records:e.target.value}))} required/></label>
    <button className="action" disabled={busy}>{busy?"Saving…":"Create Legal Hold"}</button>
   </form>
  </section>
  <section className="card"><h2>Legal Holds Register</h2>{loading?<p className="muted">Loading…</p>:data.holds.length===0?<p className="muted">No legal holds recorded.</p>:<div className="stack">{data.holds.map(h=><article className="card" key={h.id}>
    <div className="row" style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><h3>{h.case_reference}</h3><p className="muted small">{h.authority} · {h.scoped_record_count} scoped records</p></div><strong>{h.status.replace("_"," ").toUpperCase()}</strong></div>
    <p>{h.description}</p><p className="small">Annual return due: <b>{String(h.annual_return_due_date).slice(0,10)}</b> · 72-month deadline: <b>{String(h.ordinary_deadline).slice(0,10)}</b></p>
    {h.final_disposal_date?<p className="small">Final disposal: <b>{String(h.final_disposal_date).slice(0,10)}</b> · Extended deadline: <b>{String(h.extended_deadline).slice(0,10)}</b></p>:null}
    {h.status!=="released"&&<div className="form-grid">
      <label>Case final-disposal date<input className="field" type="date" value={disposal[h.id]||""} onChange={e=>setDisposal(v=>({...v,[h.id]:e.target.value}))}/></label>
      <button className="secondary" disabled={busy||!disposal[h.id]} onClick={()=>saveDisposal(h.id)}>Save final-disposal date</button>
      {h.extended_deadline&&<><label>Release approval reason<input className="field" maxLength={500} value={release[h.id]||""} onChange={e=>setRelease(v=>({...v,[h.id]:e.target.value}))} placeholder="Enter CA / legal approval reference"/></label><label className="small"><input type="checkbox" checked={confirmRelease[h.id]===true} onChange={e=>setConfirmRelease(v=>({...v,[h.id]:e.target.checked}))}/> I confirm no other legal hold, appeal, investigation or retention rule applies to these records.</label><button className="action" disabled={busy||!release[h.id]||confirmRelease[h.id]!==true} onClick={()=>releaseHold(h.id)}>Release after deadline & approval</button></>}
    </div>}
   </article>)}</div>}</section>
  <section className="card"><h2>CA Review & Sign-off Register</h2>
   <p className="muted small">Record a CA's review decision and supporting notes. This is an evidence log only: the app does not verify the CA's identity, membership status or professional opinion.</p>
   <form className="form-grid" onSubmit={submitCAReview}>
    <label>Legal hold<select className="field" value={caReview.holdId} onChange={e=>setCaReview(v=>({...v,holdId:e.target.value}))} required><option value="">Select case</option>{data.holds.filter(h=>h.status!=="released").map(h=><option key={h.id} value={h.id}>{h.case_reference}</option>)}</select></label>
    <label>CA name<input className="field" maxLength={160} value={caReview.caName} onChange={e=>setCaReview(v=>({...v,caName:e.target.value}))} required/></label>
    <label>CA membership / registration number<input className="field" maxLength={40} value={caReview.caRegistrationNumber} onChange={e=>setCaReview(v=>({...v,caRegistrationNumber:e.target.value.toUpperCase()}))} required/></label>
    <label>Review decision<select className="field" value={caReview.reviewStatus} onChange={e=>setCaReview(v=>({...v,reviewStatus:e.target.value}))}><option value="approved">Approved</option><option value="changes_requested">Changes requested</option><option value="rejected">Rejected</option></select></label>
    <label>Review notes / reference<textarea className="field" rows={3} maxLength={2000} value={caReview.reviewNotes} onChange={e=>setCaReview(v=>({...v,reviewNotes:e.target.value}))} required/></label>
    <button className="action" disabled={busy||!caReview.holdId}>{busy?"Saving…":"Record CA Review"}</button>
   </form>
   <h3>Review history</h3>{data.caReviews.length===0?<p className="muted">No CA reviews recorded.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Case</th><th>CA</th><th>Registration</th><th>Decision</th><th>Reviewed</th><th>Notes</th></tr></thead><tbody>{data.caReviews.map(r=><tr key={r.id}><td>{r.case_reference}</td><td>{r.ca_name}</td><td>{r.ca_registration_number}</td><td>{r.review_status.replace("_"," ")}</td><td>{new Date(r.reviewed_at).toLocaleString("en-IN")}</td><td>{r.review_notes}</td></tr>)}</tbody></table></div>}
  </section>
  <section className="card"><h2>Record Storage Cost</h2><p className="muted small">Enter actual provider invoices or a documented allocation/estimate. Keep these categories separate in reports.</p>
   <form className="form-grid" onSubmit={createCost}>
    <label>Related legal hold (optional)<select className="field" value={cost.holdId} onChange={e=>setCost(v=>({...v,holdId:e.target.value}))}><option value="">General storage cost</option>{data.holds.map(h=><option key={h.id} value={h.id}>{h.case_reference}</option>)}</select></label>
    <label>Period start<input className="field" type="date" value={cost.periodStart} onChange={e=>setCost(v=>({...v,periodStart:e.target.value}))} required/></label>
    <label>Period end<input className="field" type="date" value={cost.periodEnd} onChange={e=>setCost(v=>({...v,periodEnd:e.target.value}))} required/></label>
    <label>Storage tier<select className="field" value={cost.storageTier} onChange={e=>setCost(v=>({...v,storageTier:e.target.value}))}><option value="hot">Hot</option><option value="cool">Cool</option><option value="archive">Archive</option><option value="backup">Backup</option><option value="other">Other</option></select></label>
    <label>Provider<input className="field" maxLength={120} placeholder="Cloud / NAS / external storage provider" value={cost.provider} onChange={e=>setCost(v=>({...v,provider:e.target.value}))} required/></label>
    <label>Stored bytes<input className="field" type="number" min="0" step="1" value={cost.bytesStored} onChange={e=>setCost(v=>({...v,bytesStored:e.target.value}))}/></label>
    <label>Amount<input className="field" type="number" min="0" step="0.01" value={cost.amount} onChange={e=>setCost(v=>({...v,amount:e.target.value}))} required/></label>
    <label>Currency<input className="field" maxLength={3} value={cost.currency} onChange={e=>setCost(v=>({...v,currency:e.target.value.toUpperCase()}))} required/></label>
    <label>Cost basis<select className="field" value={cost.costBasis} onChange={e=>setCost(v=>({...v,costBasis:e.target.value}))}><option value="actual_invoice">Actual invoice</option><option value="allocated">Allocated cost</option><option value="estimate">Estimate</option></select></label>
    <label>Invoice reference<input className="field" maxLength={160} value={cost.invoiceReference} onChange={e=>setCost(v=>({...v,invoiceReference:e.target.value}))}/></label>
    <label>Notes<input className="field" maxLength={1000} value={cost.notes} onChange={e=>setCost(v=>({...v,notes:e.target.value}))}/></label>
    <button className="action" disabled={busy}>{busy?"Saving…":"Save Storage Cost"}</button>
   </form>
  </section>
  <section className="card"><div className="row" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h2>Storage Cost Summary</h2><button type="button" className="secondary" onClick={exportCosts} disabled={!data.costs.length}>Export CA Expense CSV</button></div><p className="muted small">Management report for identifying incremental costs and preparing records for the CA. The export includes the latest 250 entries shown here; it is not a claim for government reimbursement.</p>
   {data.totals.length===0?<p className="muted">No storage costs recorded.</p>:<div className="table-wrap"><table className="table"><thead><tr><th>Scope</th><th>Cost basis</th><th>Currency</th><th>Total</th></tr></thead><tbody>{data.totals.map((t,i)=><tr key={t.cost_basis+t.currency+i}><td>{t.cost_scope.replace("_"," ")}</td><td>{t.cost_basis.replace("_"," ")}</td><td>{t.currency}</td><td><b>{money(Number(t.total),t.currency)}</b></td></tr>)}</tbody></table></div>}
   <h3>Cost entries</h3><div className="table-wrap"><table className="table"><thead><tr><th>Period</th><th>Hold</th><th>Tier / Provider</th><th>Basis</th><th>Amount</th></tr></thead><tbody>{data.costs.map(c=><tr key={c.id}><td>{String(c.period_start).slice(0,10)} – {String(c.period_end).slice(0,10)}</td><td>{c.case_reference||"General"}</td><td>{c.storage_tier} / {c.provider}</td><td>{c.cost_basis.replace("_"," ")}</td><td>{money(Number(c.amount),c.currency)}</td></tr>)}</tbody></table></div>
  </section>
  <section className="card"><h2>Important controls</h2><ul><li>Only Owner/Admin can access this module.</li><li>Only scoped records are attached to a legal hold.</li><li>Release is blocked until final disposal date + one year or the ordinary deadline, whichever is later.</li><li>Release also requires an explicit approval reason and confirmation that no other retention rule or hold applies.</li><li>This module records holds and costs; it does not yet move files to archive storage or automatically prevent deletion in every business module.</li></ul></section>
 </main>;
}
