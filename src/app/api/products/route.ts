import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
export const runtime = "nodejs";
export async function GET() {
  const { session, response } = await requireSession(); if (response) return response;
  const rows = await db()`SELECT p.id,p.sku,p.barcode,p.name,p.category,p.unit,p.selling_price,p.tax_rate,COALESCE(bi.quantity,0) AS stock,p.stock AS total_stock,p.reorder_level,p.expiry_date FROM products p LEFT JOIN users employee ON employee.id=${session!.userId} AND employee.tenant_id=p.tenant_id LEFT JOIN branch_inventory bi ON bi.tenant_id=p.tenant_id AND bi.branch_id=employee.branch_id AND bi.product_id=p.id WHERE p.tenant_id=${session!.tenantId} AND p.active=true ORDER BY p.name`;
  return NextResponse.json({ products: rows });
}
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession(); if (response) return response;
  if (!["owner","admin","manager"].includes(session!.role)) return NextResponse.json({error:"Permission denied."},{status:403});
  try {
    const b = await request.json();
    const name=String(b.name??"").trim();
    const price=Number(b.sellingPrice), stock=Number(b.stock??0), tax=Number(b.taxRate??0);
    if(!name||name.length>180||!Number.isFinite(price)||price<0||!Number.isFinite(stock)||stock<0||!Number.isFinite(tax)||tax<0||tax>100) return NextResponse.json({error:"Enter a valid product name, price, stock and tax."},{status:400});
    const rows=await db().begin(async tx=>{
      const actor=await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
      const branchId=actor[0]?.branch_id;
      if(!branchId)throw new Error("Your employee account is not assigned to a branch.");
      // Serialize SKU allocation per tenant so concurrent product creation cannot reuse a number.
      await tx`SELECT pg_advisory_xact_lock(hashtext(${session!.tenantId}::text), 731204)`
      const sequenceRows=await tx`SELECT COALESCE(MAX(substring(sku from 5)::bigint),0)+1 AS next_number FROM products WHERE tenant_id=${session!.tenantId} AND sku ~ '^SKU-[0-9]+(tenant_id,sku,barcode,name,category,unit,purchase_price,selling_price,tax_rate,stock,reorder_level,expiry_date) VALUES(${session!.tenantId},${sku},${b.barcode||null},${name},${b.category||null},${b.unit||"pcs"},${Number(b.purchasePrice||0)},${price},${tax},${stock},${Number(b.reorderLevel||0)},${b.expiryDate||null}) RETURNING id,sku,name,selling_price,stock`;
      await tx`INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES(${session!.tenantId},${branchId},${created[0].id},${stock})`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"product.created",entityType:"product",entityId:String(created[0].id),summary:`Created product ${name} (SKU ${sku})`,afterData:{...created[0],branchId,branchStock:stock}});
      return created;
    });
    return NextResponse.json({product:rows[0]},{status:201});
  } catch(e) { const msg=String(e); return NextResponse.json({error:msg.includes("products_tenant_sku")||msg.includes("unique")?"SKU already exists.":"Could not save product."},{status:400}); }
}
`
      const sku="SKU-"+String(sequenceRows[0].next_number).padStart(6,"0");
      const created=await tx`INSERT INTO products(tenant_id,sku,barcode,name,category,unit,purchase_price,selling_price,tax_rate,stock,reorder_level,expiry_date) VALUES(${session!.tenantId},${sku},${b.barcode||null},${name},${b.category||null},${b.unit||"pcs"},${Number(b.purchasePrice||0)},${price},${tax},${stock},${Number(b.reorderLevel||0)},${b.expiryDate||null}) RETURNING id,sku,name,selling_price,stock`;
      await tx`INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES(${session!.tenantId},${branchId},${created[0].id},${stock})`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"product.created",entityType:"product",entityId:String(created[0].id),summary:`Created product ${name} (SKU ${sku})`,afterData:{...created[0],branchId,branchStock:stock}});
      return created;
    });
    return NextResponse.json({product:rows[0]},{status:201});
  } catch(e) { const msg=String(e); return NextResponse.json({error:msg.includes("products_tenant_sku")||msg.includes("unique")?"SKU already exists.":"Could not save product."},{status:400}); }
}
