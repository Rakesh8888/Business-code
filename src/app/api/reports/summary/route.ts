import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, isValidDateOnly } from "@/lib/http";
import { requireFeature } from "@/lib/features";
export const runtime="nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function GET(request:NextRequest){
 const {session,response}=await requireSession();if(response)return response;
 const disabled=await requireFeature(session!.tenantId,"reports");if(disabled)return disabled;
 if(!["owner","admin","manager"].includes(session!.role))return NextResponse.json({error:"Permission denied."},{status:403});
 const from=request.nextUrl.searchParams.get("from")||new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
 const to=request.nextUrl.searchParams.get("to")||from;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||!isValidDateOnly(from)||!isValidDateOnly(to)||from>to)return NextResponse.json({error:"Use valid from/to dates."},{status:400});
 const sql=db(),tenant=session!.tenantId;
 const [sales,top,low,expenses,cancellations,refunds,refundReasons]=await Promise.all([
  sql`SELECT count(*)::int AS bills,coalesce(sum(grand_total),0) AS sales,coalesce(sum(tax_total),0) AS tax,coalesce(sum(discount),0) AS discounts FROM sales WHERE tenant_id=${tenant} AND status='completed' AND created_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`,
  sql`SELECT si.product_name,sum(si.quantity) AS quantity,sum(si.line_total) AS amount FROM sale_items si JOIN sales s ON s.id=si.sale_id AND s.tenant_id=si.tenant_id WHERE si.tenant_id=${tenant} AND s.status='completed' AND s.created_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND s.created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') GROUP BY si.product_name ORDER BY quantity DESC LIMIT 10`,
  sql`SELECT id,name,sku,stock,reorder_level FROM products WHERE tenant_id=${tenant} AND active=true AND stock<=reorder_level ORDER BY stock LIMIT 20`,
  sql`SELECT coalesce(sum(amount),0) AS total FROM expenses WHERE tenant_id=${tenant} AND spent_on BETWEEN ${from}::date AND ${to}::date`,
  sql`SELECT count(*)::int AS cancelled_bills,coalesce(sum(grand_total),0)::numeric(14,2) AS cancelled_bill_value,count(DISTINCT cancelled_by)::int AS cancelling_users FROM sales WHERE tenant_id=${tenant} AND status='cancelled' AND cancelled_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND cancelled_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`,
  sql`SELECT count(*)::int AS refund_transactions,coalesce(sum(r.amount),0)::numeric(14,2) AS refunded_total,count(DISTINCT r.sale_id)::int AS bills_refunded,count(DISTINCT r.created_by)::int AS refund_actors,min(r.created_at) AS first_refund_at,max(r.created_at) AS last_refund_at FROM sale_refunds r WHERE r.tenant_id=${tenant} AND r.created_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND r.created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`,
  sql`SELECT r.reason,count(*)::int AS transactions,coalesce(sum(r.amount),0)::numeric(14,2) AS total FROM sale_refunds r WHERE r.tenant_id=${tenant} AND r.created_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND r.created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') GROUP BY r.reason ORDER BY total DESC,transactions DESC LIMIT 20`
 ]);
 return NextResponse.json({from,to,timezone:"Asia/Kolkata",sales:sales[0],cancellations:cancellations[0],refunds:refunds[0],refundReasons,topProducts:top,lowStock:low,expenses:expenses[0]},{headers:{"Cache-Control":"no-store","Vary":"Cookie"}});
}
