import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
export async function GET() {
  const { session, response } = await requireSession(); if (response) return response;
  const rows = await db()`SELECT id, sku, barcode, name, category, unit, selling_price, tax_rate, stock, reorder_level, expiry_date FROM products WHERE tenant_id = ${session!.tenantId} AND active = true ORDER BY name`;
  return NextResponse.json({ products: rows });
}
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession(); if (response) return response;
  if (!["owner","admin","manager"].includes(session!.role)) return NextResponse.json({error:"Permission denied."},{status:403});
  try {
    const b = await request.json();
    const sku=String(b.sku??"").trim(), name=String(b.name??"").trim();
    const price=Number(b.sellingPrice), stock=Number(b.stock??0), tax=Number(b.taxRate??0);
    if(!sku||!name||!Number.isFinite(price)||price<0||!Number.isFinite(stock)||stock<0||!Number.isFinite(tax)||tax<0||tax>100) return NextResponse.json({error:"Enter valid SKU, product name, price, stock and tax."},{status:400});
    const rows=await db()`INSERT INTO products(tenant_id,sku,barcode,name,category,unit,purchase_price,selling_price,tax_rate,stock,reorder_level,expiry_date) VALUES(${session!.tenantId},${sku},${b.barcode||null},${name},${b.category||null},${b.unit||"pcs"},${Number(b.purchasePrice||0)},${price},${tax},${stock},${Number(b.reorderLevel||0)},${b.expiryDate||null}) RETURNING id,sku,name,selling_price,stock`;
    return NextResponse.json({product:rows[0]},{status:201});
  } catch(e) { const msg=String(e); return NextResponse.json({error:msg.includes("products_tenant_sku")||msg.includes("unique")?"SKU already exists.":"Could not save product."},{status:400}); }
}
