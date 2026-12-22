import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
export const runtime = "nodejs";
type Ctx={params:Promise<{id:string}>};
export async function PATCH(request:NextRequest,context:Ctx){
  const originError = requireSameOrigin(request);
  if (originError) return originError;
 const {session,response}=await requireSession();if(response)return response;
 if(!["owner","admin","manager"].includes(session!.role))return NextResponse.json({error:"Permission denied."},{status:403});
 const {id}=await context.params;const b=await request.json();
 const name=String(b.name??"").trim(),price=Number(b.sellingPrice),stock=Number(b.stock),tax=Number(b.taxRate??0);
 if(!name||!Number.isFinite(price)||price<0||!Number.isFinite(stock)||stock<0||!Number.isFinite(tax)||tax<0||tax>100)return NextResponse.json({error:"Invalid product values."},{status:400});
 const rows=await db().begin(async tx=>{
  const actor=await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
  const branchId=actor[0]?.branch_id;
  if(!branchId)throw new Error("Your employee account is not assigned to a branch.");
  const before=await tx`SELECT id,name,sku,selling_price,stock,tax_rate FROM products WHERE id=${id} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
  if(!before.length)return [];
  const branchRows=await tx`SELECT quantity FROM branch_inventory WHERE tenant_id=${session!.tenantId} AND branch_id=${branchId} AND product_id=${id} FOR UPDATE`;
  const previousBranchStock=Number(branchRows[0]?.quantity||0);
  const delta=stock-previousBranchStock;
  if(Number(before[0].stock)+delta<0)throw new Error("Branch stock adjustment would make total business stock negative.");
  const updated=await tx`UPDATE products SET name=${name},selling_price=${price},stock=stock+${delta},tax_rate=${tax},updated_at=now() WHERE id=${id} AND tenant_id=${session!.tenantId} AND active=true RETURNING id,name,sku,selling_price,stock,tax_rate`;
  await tx`INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES(${session!.tenantId},${branchId},${id},${stock}) ON CONFLICT(tenant_id,branch_id,product_id) DO UPDATE SET quantity=EXCLUDED.quantity,updated_at=now()`;
  await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"product.updated",entityType:"product",entityId:id,summary:`Updated product ${updated[0].name} (SKU ${updated[0].sku})`,beforeData:{...before[0],branchStock:previousBranchStock},afterData:{...updated[0],branchStock:stock}});
  return updated;
 });
 if(!rows.length)return NextResponse.json({error:"Product not found."},{status:404});
 return NextResponse.json({product:rows[0]});
}
export async function DELETE(_request:NextRequest,context:Ctx){
 const originError = requireSameOrigin(_request); if(originError)return originError;
 const {session,response}=await requireSession();if(response)return response;
 if(!["owner","admin"].includes(session!.role))return NextResponse.json({error:"Permission denied."},{status:403});
 const {id}=await context.params;
 const rows=await db().begin(async tx=>{
  const before=await tx`SELECT id,name,sku,active FROM products WHERE id=${id} AND tenant_id=${session!.tenantId} FOR UPDATE`;
  if(!before.length)return [];
  const updated=await tx`UPDATE products SET active=false,updated_at=now() WHERE id=${id} AND tenant_id=${session!.tenantId} RETURNING id`;
  await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"product.archived",entityType:"product",entityId:id,summary:`Archived product ${before[0].name} (SKU ${before[0].sku})`,beforeData:before[0],afterData:{active:false}});
  return updated;
 });
 return rows.length?NextResponse.json({success:true}):NextResponse.json({error:"Product not found."},{status:404});
}
