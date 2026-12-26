import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin, isValidDateOnly } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { requireFeature, featureEnabled } from "@/lib/features";
import { resolveLoyaltyTier } from "@/lib/loyalty-slabs.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export async function GET(request:NextRequest){
 const {session,response}=await requireSession();if(response)return response;
 const limit=Math.min(100,Math.max(1,Number(request.nextUrl.searchParams.get("limit")||50)));
 const rows=await db()`SELECT s.id,s.invoice_no,s.subtotal,s.tax_total,s.discount,s.grand_total,s.payment_method,s.payment_status,s.status,s.order_channel,s.marketplace,s.marketplace_order_id,s.cancellation_reason,s.cancelled_at,s.cancelled_by,COALESCE(c.full_name,'Former / unavailable user') AS cancelled_by_name,s.created_at, COALESCE(p.paid,0)::numeric(14,2) AS paid_amount, COALESCE(r.refunded,0)::numeric(14,2) AS refunded_amount, COALESCE(r.refund_history,'[]'::json) AS refund_history FROM sales s LEFT JOIN users c ON c.id=s.cancelled_by AND c.tenant_id=s.tenant_id LEFT JOIN (SELECT sale_id,tenant_id,SUM(amount) AS paid FROM sale_payments GROUP BY sale_id,tenant_id) p ON p.sale_id=s.id AND p.tenant_id=s.tenant_id LEFT JOIN LATERAL (SELECT SUM(rf.amount) AS refunded, json_agg(json_build_object('id',rf.id,'amount',rf.amount,'payment_method',rf.payment_method,'reference_no',rf.reference_no,'reason',rf.reason,'status',rf.status,'created_at',rf.created_at,'created_by',rf.created_by,'created_by_name',COALESCE(u.full_name,'Former / unavailable user')) ORDER BY rf.created_at DESC) AS refund_history FROM sale_refunds rf LEFT JOIN users u ON u.id=rf.created_by AND u.tenant_id=rf.tenant_id WHERE rf.sale_id=s.id AND rf.tenant_id=s.tenant_id) r ON true WHERE s.tenant_id=${session!.tenantId} AND (${["owner","admin"].includes(session!.role)?null:session!.userId}::uuid IS NULL OR s.branch_id=(SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId})) ORDER BY s.created_at DESC LIMIT ${limit}`;
 return NextResponse.json({sales:rows},{headers:{"Cache-Control":"no-store","Vary":"Cookie"}});
}
export async function POST(request:NextRequest){
  const originError = requireSameOrigin(request);
  if (originError) return originError;
 const {session,response}=await requireSession();if(response)return response;
 try{
  const b=await request.json();const idempotencyKey=b.idempotencyKey==null?null:String(b.idempotencyKey);if(idempotencyKey!==null&&!/^[0-9a-f-]{36}$/i.test(idempotencyKey))return NextResponse.json({error:"Invalid idempotency key."},{status:400});const documentDate=String(b.documentDate||new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(!isValidDateOnly(documentDate))return NextResponse.json({error:"Enter a valid invoice date."},{status:400});const lines=Array.isArray(b.items)?b.items:[];
  if(!lines.length||lines.length>100)return NextResponse.json({error:"A bill must contain 1 to 100 items."},{status:400});
  // Merge duplicate product rows before stock validation. Otherwise two rows can
  // each pass against the same pre-sale stock and collectively oversell inventory.
  const aggregatedLines = new Map<string, number>();
  for (const line of lines) {
    const productId = String(line.productId || "");
    const quantity = Number(line.quantity);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) {
      return NextResponse.json({ error: "Invalid product or quantity." }, { status: 400 });
    }
    const combined = (aggregatedLines.get(productId) || 0) + quantity;
    if (!Number.isFinite(combined) || combined > 100000) {
      return NextResponse.json({ error: "Combined product quantity is too large." }, { status: 400 });
    }
    aggregatedLines.set(productId, combined);
  }
  const discount=Number(b.discount||0);if(!Number.isFinite(discount)||discount<0)return NextResponse.json({error:"Invalid discount."},{status:400});
  if(discount>0 && !["owner","admin","manager"].includes(session!.role))return NextResponse.json({error:"Only management can apply invoice discounts."},{status:403});
  const orderChannel=String(b.orderChannel||"walk_in");
  const marketplace=b.marketplace==null||b.marketplace===""?null:String(b.marketplace);
  const marketplaceOrderId=b.marketplaceOrderId==null||b.marketplaceOrderId===""?null:String(b.marketplaceOrderId).trim();
  if(!["walk_in","online"].includes(orderChannel))return NextResponse.json({error:"Invalid order type."},{status:400});
  if(orderChannel==="online"){
   const disabled=await requireFeature(session!.tenantId,"online_orders");
   if(disabled)return disabled;
   if(!["blinkit","amazon","swiggy_instamart","bigbasket","zepto","other"].includes(marketplace||""))return NextResponse.json({error:"Choose a valid online order platform."},{status:400});
   if(marketplaceOrderId&&marketplaceOrderId.length>120)return NextResponse.json({error:"Platform order ID must be 120 characters or fewer."},{status:400});
  }else if(marketplace||marketplaceOrderId){
   return NextResponse.json({error:"Marketplace details are only allowed for Online Customer orders."},{status:400});
  }
  const paymentStatus=String(b.paymentStatus||"paid");
  const paymentMethod=String(b.paymentMethod||"cash");
  if(!["paid","partial","due"].includes(paymentStatus))return NextResponse.json({error:"Invalid payment status."},{status:400});
  if(!["cash","upi","card","bank","other","split"].includes(paymentMethod))return NextResponse.json({error:"Invalid payment method."},{status:400});
  const paymentBreakdown=Array.isArray(b.paymentBreakdown)?b.paymentBreakdown:[];
  if(paymentMethod==="split"&&(!paymentBreakdown.length||paymentBreakdown.some((x:any)=>!["cash","upi","card","bank","other"].includes(String(x.method))||!Number.isFinite(Number(x.amount))||Number(x.amount)<=0)))return NextResponse.json({error:"Enter valid Cash and/or UPI amounts."},{status:400});
  const traceEnabled = await featureEnabled(session!.tenantId, "trace360");
  const loyaltyEnabled = await featureEnabled(session!.tenantId, "loyalty");
  const result=await db().begin(async tx=>{
   if(idempotencyKey){
    await tx`SELECT pg_advisory_xact_lock(hashtext(${session!.tenantId}),hashtext(${idempotencyKey}))`;
    const existing=await tx`SELECT id,invoice_no,grand_total,created_at FROM sales WHERE tenant_id=${session!.tenantId} AND idempotency_key=${idempotencyKey} LIMIT 1`;
    if(existing.length)return {sale:{id:existing[0].id,invoice_no:existing[0].invoice_no,grand_total:existing[0].grand_total,created_at:existing[0].created_at},duplicate:true};
   }
   const actor=await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
   const branchId=actor[0]?.branch_id;
   if(!branchId)throw new Error("Your employee account is not assigned to a branch.");
   let subtotal=0,taxTotal=0;const prepared=[];
   let resolvedCustomerId=b.customerId?String(b.customerId):null;
   let phoneInput=String(b.customerPhone||"").trim();
   if(resolvedCustomerId){
    const scopedCustomer=await tx`SELECT id,phone FROM customers WHERE id=${resolvedCustomerId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
    if(!scopedCustomer.length)throw new Error("Customer not found in this business account.");
    if(!phoneInput)phoneInput=String(scopedCustomer[0].phone||"");
   }
   let phoneDigits=phoneInput.replace(/[^0-9]/g,"");
   if(phoneDigits.startsWith("00"))phoneDigits=phoneDigits.slice(2);
   const hasCountryCode=phoneInput.startsWith("+")||phoneInput.startsWith("00")||phoneDigits.length>10;
   const phoneE164=hasCountryCode&&phoneDigits.length>=8&&phoneDigits.length<=15?"+"+phoneDigits:null;
   if(phoneInput&&(phoneDigits.length<8||phoneDigits.length>15||((b.whatsappBillConsent===true||b.whatsappMarketingConsent===true)&&!phoneE164)))throw new Error("For WhatsApp consent, use a valid number with country code, for example +91 9876543210.");
   if(!resolvedCustomerId&&phoneDigits&&String(b.customerName||"").trim()){
    const foundCustomer=await tx.unsafe("SELECT id FROM customers WHERE tenant_id=$1 AND regexp_replace(coalesce(phone,''),'[^0-9]','','g')=$2 LIMIT 1",[session!.tenantId,phoneDigits]);
    if(foundCustomer[0])resolvedCustomerId=String(foundCustomer[0].id);
    else{
     const created=await tx.unsafe("INSERT INTO customers(tenant_id,name,phone) VALUES($1,$2,$3) RETURNING id",[session!.tenantId,String(b.customerName).trim().slice(0,160),phoneInput]);
     resolvedCustomerId=String(created[0].id);
    }
   }
   for(const [id, qty] of aggregatedLines){
    const found=await tx`SELECT id,name,unit,selling_price,tax_rate,stock,expiry_date FROM products WHERE id=${id} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
    const p=found[0];if(!p)throw new Error("A product was not found.");
    const branchStock=await tx`SELECT quantity FROM branch_inventory WHERE tenant_id=${session!.tenantId} AND branch_id=${branchId} AND product_id=${id} FOR UPDATE`;
    if(!branchStock.length||Number(branchStock[0].quantity)<qty)throw new Error("Insufficient stock at your assigned branch for "+p.name+".");
    if(Number(p.stock)<qty)throw new Error("Insufficient total business stock for "+p.name+".");
    if(p.expiry_date && new Date(String(p.expiry_date))<new Date(new Date().toISOString().slice(0,10)))throw new Error("Expired product cannot be sold: "+p.name+".");
    const base=money(Number(p.selling_price)*qty),tax=money(base*Number(p.tax_rate)/100);
    subtotal=money(subtotal+base);taxTotal=money(taxTotal+tax);
    prepared.push({id,name:String(p.name),unit:String(p.unit||"pcs"),qty,price:Number(p.selling_price),rate:Number(p.tax_rate),tax,total:money(base+tax)});
   }
   if(discount>subtotal+taxTotal)throw new Error("Discount cannot exceed bill total.");
   const policy=await tx`SELECT max_discount_percent FROM tenant_discount_policies WHERE tenant_id=${session!.tenantId} LIMIT 1`;
   const maxDiscountPercent=Number(policy[0]?.max_discount_percent??20);
   const discountPercent=subtotal+taxTotal>0?discount/(subtotal+taxTotal)*100:0;
   if(discountPercent>maxDiscountPercent&& !["owner","admin"].includes(session!.role))throw new Error("This discount exceeds the company limit of "+maxDiscountPercent+"%. Owner/Admin approval is required.");
   const grand=money(subtotal+taxTotal-discount);
   const paidAmount=paymentStatus==="paid"?grand:paymentStatus==="partial"?Number(b.amountPaid||0):0;
   const normalizedBreakdown=paymentMethod==="split"?paymentBreakdown.map((x:any)=>({method:String(x.method),amount:money(Number(x.amount))})):[];
   const breakdownTotal=money(normalizedBreakdown.reduce((sum:number,x:any)=>sum+x.amount,0));
   if(!Number.isFinite(paidAmount)||paidAmount<0||paidAmount>grand||(paymentStatus==="partial"&&(paidAmount<=0||paidAmount>=grand)))throw new Error("Enter a valid amount received for this bill.");
   if(paymentMethod==="split"&&(breakdownTotal<=0||breakdownTotal>grand||Math.abs(breakdownTotal-paidAmount)>0.009))throw new Error("Cash + UPI total must match the amount received.");
   if(paidAmount>0&&(paymentMethod==="cash"||(paymentMethod==="split"&&normalizedBreakdown.some((x:any)=>x.method==="cash")))){
    const shift=await tx.unsafe("SELECT id FROM cashier_shifts WHERE tenant_id=$1 AND user_id=$2 AND status='open' LIMIT 1 FOR UPDATE",[session!.tenantId,session!.userId]);
    if(!shift.length)throw new Error("Open your cashier shift before accepting cash payments.");
   }
   const invoice="SIVA-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+crypto.randomUUID().slice(0,8).toUpperCase();
   const saleRows=await tx`INSERT INTO sales(tenant_id,invoice_no,idempotency_key,customer_id,subtotal,tax_total,discount,grand_total,payment_method,payment_status,order_channel,marketplace,marketplace_order_id,notes,created_by,document_date) VALUES(${session!.tenantId},${invoice},${idempotencyKey},${resolvedCustomerId},${subtotal},${taxTotal},${discount},${grand},${paymentMethod},${paymentStatus},${orderChannel},${marketplace},${marketplaceOrderId},${b.notes||null},${session!.userId},${documentDate}::date) RETURNING id,invoice_no,grand_total,created_at,document_date,bill_tracking_id,branch_id,pos_terminal_code,bill_verification_token`;
   const sale=saleRows[0];
   if(paidAmount>0){const receipts=paymentMethod==="split"?normalizedBreakdown:[{method:paymentMethod,amount:paidAmount}];for(const receipt of receipts)await tx`INSERT INTO sale_payments(tenant_id,sale_id,amount,payment_method,received_by) VALUES(${session!.tenantId},${sale.id},${receipt.amount},${receipt.method},${session!.userId})`;}
   let loyaltyResult: { stamps: number; stampsRequired: number; stampCount: number; cardNumber: number; completedCards: number; reason?: string } | null = null;
   if (loyaltyEnabled && resolvedCustomerId) {
    const settingsRows = await tx`SELECT stamps_required FROM loyalty_program_settings WHERE tenant_id=${session!.tenantId} FOR UPDATE`;
    const stampsRequired = Number(settingsRows[0]?.stamps_required ?? 10);
    let tiers = await tx`SELECT minimum_purchase_amount, stamps_awarded FROM loyalty_stamp_tiers
      WHERE tenant_id=${session!.tenantId}
      ORDER BY minimum_purchase_amount DESC`;
    // Exactly one highest matching slab; custom Owner rules replace defaults.
    const selectedTier = resolveLoyaltyTier(grand, tiers.map(tier => ({
      minimum_purchase_amount: Number(tier.minimum_purchase_amount),
      stamps_awarded: Number(tier.stamps_awarded),
    })));
    if (paymentStatus !== "paid" || paidAmount < grand) {
     loyaltyResult = { stamps: 0, stampsRequired, stampCount: 0, cardNumber: 0, completedCards: 0, reason: "Full payment is required to earn loyalty stamps." };
    } else if (!selectedTier) {
     loyaltyResult = { stamps: 0, stampsRequired, stampCount: 0, cardNumber: 0, completedCards: 0, reason: "Bill value does not meet the first loyalty slab." };
    } else {
     const stampsEarned = Number(selectedTier.stamps_awarded);
     const tierMinimumAmount = Number(selectedTier.minimum_purchase_amount);
     await tx`SELECT id FROM customers WHERE id=${resolvedCustomerId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
     let remaining = stampsEarned;
     let latestCardNumber = 0;
     let latestStampCount = 0;
     let completedCards = 0;
     while (remaining > 0) {
      let cards = await tx`SELECT id, card_number, stamp_count, stamps_required FROM loyalty_cards
       WHERE tenant_id=${session!.tenantId} AND customer_id=${resolvedCustomerId} AND status='active'
       ORDER BY card_number DESC LIMIT 1 FOR UPDATE`;
      if (!cards.length) {
       const numbers = await tx`SELECT COALESCE(MAX(card_number),0)+1 AS next_number FROM loyalty_cards
         WHERE tenant_id=${session!.tenantId} AND customer_id=${resolvedCustomerId}`;
       cards = await tx`INSERT INTO loyalty_cards(tenant_id,customer_id,card_number,stamp_count,stamps_required,status)
         VALUES(${session!.tenantId},${resolvedCustomerId},${Number(numbers[0].next_number)},0,${stampsRequired},'active')
         RETURNING id,card_number,stamp_count,stamps_required`;
      }
      const card = cards[0];
      const cardRemaining = Number(card.stamps_required) - Number(card.stamp_count);
      const award = Math.min(remaining, cardRemaining);
      const nextCount = Number(card.stamp_count) + award;
      const complete = nextCount >= Number(card.stamps_required);
      await tx`INSERT INTO loyalty_stamp_events(tenant_id,customer_id,card_id,sale_id,stamps_awarded,qualifying_amount,tier_minimum_amount,awarded_by)
       VALUES(${session!.tenantId},${resolvedCustomerId},${card.id},${sale.id},${award},${grand},${tierMinimumAmount},${session!.userId})`;
      await tx`UPDATE loyalty_cards SET stamp_count=${nextCount},status=${complete ? "completed" : "active"},
       completed_at=CASE WHEN ${complete} THEN now() ELSE NULL END
       WHERE id=${card.id} AND tenant_id=${session!.tenantId}`;
      remaining -= award;
      latestCardNumber = Number(card.card_number);
      latestStampCount = nextCount;
      if (complete) completedCards += 1;
     }
     loyaltyResult = { stamps: stampsEarned, stampsRequired, stampCount: latestStampCount,
       cardNumber: latestCardNumber, completedCards };
    }
   }
   if(phoneE164){
    const current=await tx.unsafe("SELECT customer_id,whatsapp_bill_consent,whatsapp_marketing_consent FROM customer_messaging_preferences WHERE tenant_id=$1 AND phone_e164=$2 FOR UPDATE",[session!.tenantId,phoneE164]);
    const billGranted=b.whatsappBillConsent===true;
    const marketingGranted=b.whatsappMarketingConsent===true;
    await tx.unsafe(
     "INSERT INTO customer_messaging_preferences(tenant_id,customer_id,phone_e164,whatsapp_bill_consent,whatsapp_marketing_consent,bill_consent_at,marketing_consent_at,consent_source,notice_version) VALUES($1,$2,$3,$4,$5,CASE WHEN $4 THEN now() ELSE NULL END,CASE WHEN $5 THEN now() ELSE NULL END,'pos','2026-11-30-v1') ON CONFLICT(tenant_id,phone_e164) DO UPDATE SET customer_id=coalesce(EXCLUDED.customer_id,customer_messaging_preferences.customer_id),whatsapp_bill_consent=customer_messaging_preferences.whatsapp_bill_consent OR EXCLUDED.whatsapp_bill_consent,whatsapp_marketing_consent=customer_messaging_preferences.whatsapp_marketing_consent OR EXCLUDED.whatsapp_marketing_consent,bill_consent_at=CASE WHEN EXCLUDED.whatsapp_bill_consent THEN now() ELSE customer_messaging_preferences.bill_consent_at END,marketing_consent_at=CASE WHEN EXCLUDED.whatsapp_marketing_consent THEN now() ELSE customer_messaging_preferences.marketing_consent_at END,consent_source=CASE WHEN EXCLUDED.whatsapp_bill_consent OR EXCLUDED.whatsapp_marketing_consent THEN 'pos' ELSE customer_messaging_preferences.consent_source END,updated_at=now()",
     [session!.tenantId,resolvedCustomerId,phoneE164,billGranted,marketingGranted]
    );
    if(billGranted&&!current[0]?.whatsapp_bill_consent)await tx.unsafe("INSERT INTO customer_consent_events(tenant_id,customer_id,sale_id,phone_e164,purpose,action,source,actor_user_id) VALUES($1,$2,$3,$4,'whatsapp_bill','granted','pos',$5)",[session!.tenantId,resolvedCustomerId,sale.id,phoneE164,session!.userId]);
    if(marketingGranted&&!current[0]?.whatsapp_marketing_consent){
     await tx.unsafe("DELETE FROM marketing_suppression_list WHERE tenant_id=$1 AND phone_e164=$2",[session!.tenantId,phoneE164]);
     await tx.unsafe("INSERT INTO customer_consent_events(tenant_id,customer_id,phone_e164,purpose,action,source,actor_user_id) VALUES($1,$2,$3,'whatsapp_marketing','granted','pos',$4)",[session!.tenantId,resolvedCustomerId,phoneE164,session!.userId]);
    }
   }
   for(const item of prepared){
    await tx`UPDATE products SET stock=stock-${item.qty},updated_at=now() WHERE id=${item.id} AND tenant_id=${session!.tenantId}`;
    const inventoryUpdate=await tx`UPDATE branch_inventory SET quantity=quantity-${item.qty},updated_at=now() WHERE tenant_id=${session!.tenantId} AND branch_id=${branchId} AND product_id=${item.id} AND quantity>=${item.qty} RETURNING id`;
    if(!inventoryUpdate.length)throw new Error("Branch stock changed during checkout. Refresh inventory and try again.");
    await tx`INSERT INTO sale_items(tenant_id,sale_id,product_id,product_name,quantity,unit_price,tax_rate,tax_amount,line_total) VALUES(${session!.tenantId},${sale.id},${item.id},${item.name},${item.qty},${item.price},${item.rate},${item.tax},${item.total})`;
   }
   await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "sale.created", entityType: "sale", entityId: String(sale.id), summary: `Created invoice ${sale.invoice_no} for ₹${grand.toFixed(2)}`, afterData: { invoiceNo: sale.invoice_no, branchId: sale.branch_id, terminalCode: sale.pos_terminal_code, trackingId: sale.bill_tracking_id, items: prepared, subtotal, taxTotal, discount, discountPercent, allowedDiscountPercent:maxDiscountPercent, grandTotal: grand, paidAmount, balanceDue: money(grand-paidAmount), paymentMethod, paymentBreakdown:paymentMethod==="split"?normalizedBreakdown:[{method:paymentMethod,amount:paidAmount}], paymentStatus, orderChannel, marketplace, marketplaceOrderId } });
   const traceBranch=traceEnabled?await tx`SELECT branch_code,name FROM branches WHERE id=${sale.branch_id} AND tenant_id=${session!.tenantId} LIMIT 1`:[];
   const employee=traceEnabled?await tx`SELECT employee_code FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId} LIMIT 1`:[];
   return {sale:{id:sale.id,invoice_no:sale.invoice_no,grand_total:sale.grand_total,created_at:sale.created_at},items:prepared,subtotal,taxTotal,discount,grandTotal:grand,paidAmount,balanceDue:money(grand-paidAmount),...(loyaltyResult?{loyalty:loyaltyResult}:{}),...(traceEnabled?{trace:{trackingId:sale.bill_tracking_id,branchId:sale.branch_id,branchCode:traceBranch[0]?.branch_code,branchName:traceBranch[0]?.name,employeeId:employee[0]?.employee_code,terminalCode:sale.pos_terminal_code,verificationToken:sale.bill_verification_token}}:{})};
  });
  return NextResponse.json(result,{status:("duplicate" in result && result.duplicate)?200:201});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Could not complete sale."},{status:400});}
}
