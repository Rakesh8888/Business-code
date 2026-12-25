import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { requireFeature } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  const rows = await db()`
    SELECT t.id,t.transfer_no,t.status,t.notes,t.created_at,t.completed_at,
      sb.branch_code AS source_code,sb.name AS source_name,
      db.branch_code AS destination_code,db.name AS destination_name,
      u.full_name AS created_by_name,
      COALESCE((SELECT json_agg(json_build_object('productName',i.product_name,'quantity',i.quantity))
        FROM branch_stock_transfer_items i WHERE i.transfer_id=t.id AND i.tenant_id=t.tenant_id),'[]'::json) AS items
    FROM branch_stock_transfers t
    JOIN branches sb ON sb.id=t.source_branch_id AND sb.tenant_id=t.tenant_id
    JOIN branches db ON db.id=t.destination_branch_id AND db.tenant_id=t.tenant_id
    JOIN users u ON u.id=t.created_by AND u.tenant_id=t.tenant_id
    WHERE t.tenant_id=${session!.tenantId}
      AND (${session!.role==="manager"?session!.userId:null}::uuid IS NULL OR
        t.source_branch_id=(SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}) OR
        t.destination_branch_id=(SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}))
    ORDER BY t.created_at DESC LIMIT 100
  `;
  return NextResponse.json({ transfers: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body = await request.json();
    const sourceBranchId = String(body.sourceBranchId || "");
    const destinationBranchId = String(body.destinationBranchId || "");
    const lines = Array.isArray(body.items) ? body.items : [];
    if (sourceBranchId===destinationBranchId || !lines.length || lines.length>100) throw new Error("Choose two different branches and 1 to 100 products.");
    const quantities = new Map<string,number>();
    for (const line of lines) {
      const productId=String(line.productId||""), quantity=Number(line.quantity);
      if (!productId || !Number.isFinite(quantity) || quantity<=0 || quantity>100000) throw new Error("Invalid transfer product or quantity.");
      quantities.set(productId,(quantities.get(productId)||0)+quantity);
    }
    const transfer = await db().begin(async tx => {
      const branches = await tx`SELECT id FROM branches WHERE tenant_id=${session!.tenantId} AND id IN (${sourceBranchId},${destinationBranchId}) AND active=true FOR UPDATE`;
      if (branches.length!==2) throw new Error("Source or destination branch is not active.");
      const actor = await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
      if (session!.role==="manager" && actor[0]?.branch_id!==sourceBranchId) throw new Error("Managers can dispatch stock only from their assigned branch.");
      const transferNo="TRF-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+crypto.randomUUID().slice(0,8).toUpperCase();
      const header=await tx`INSERT INTO branch_stock_transfers(tenant_id,source_branch_id,destination_branch_id,transfer_no,notes,created_by)
        VALUES(${session!.tenantId},${sourceBranchId},${destinationBranchId},${transferNo},${String(body.notes||"").slice(0,500)||null},${session!.userId})
        RETURNING id,transfer_no,status`;
      const prepared=[];
      const stockChanges=[];
      for (const [productId,quantity] of quantities) {
        const product=await tx`SELECT id,name,stock FROM products WHERE id=${productId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
        if (!product.length) throw new Error("A transfer product was not found.");
        const inventory=await tx`SELECT quantity FROM branch_inventory WHERE tenant_id=${session!.tenantId} AND branch_id=${sourceBranchId} AND product_id=${productId} FOR UPDATE`;
        if (!inventory.length || Number(inventory[0].quantity)<quantity) throw new Error("Insufficient source-branch stock for "+String(product[0].name)+".");
        if (Number(product[0].stock)<quantity) throw new Error("Insufficient total business stock for "+String(product[0].name)+".");
        const inventoryUpdate=await tx`UPDATE branch_inventory SET quantity=quantity-${quantity},updated_at=now() WHERE tenant_id=${session!.tenantId} AND branch_id=${sourceBranchId} AND product_id=${productId} RETURNING quantity`;
        if(inventoryUpdate.length!==1 || Number(inventoryUpdate[0].quantity)!==Number(inventory[0].quantity)-quantity) {
          throw new Error("Source branch stock update failed; transfer was not dispatched.");
        }
        const productUpdate=await tx`UPDATE products SET stock=stock-${quantity},updated_at=now() WHERE id=${productId} AND tenant_id=${session!.tenantId} RETURNING stock`;
        if(productUpdate.length!==1 || Number(productUpdate[0].stock)!==Number(product[0].stock)-quantity) {
          throw new Error("Business stock update failed; transfer was not dispatched.");
        }
        await tx`INSERT INTO branch_stock_transfer_items(tenant_id,transfer_id,product_id,product_name,quantity)
          VALUES(${session!.tenantId},${header[0].id},${productId},${product[0].name},${quantity})`;
        prepared.push({productId,productName:product[0].name,quantity});
        stockChanges.push({productId,sourceBranchStock:Number(inventoryUpdate[0].quantity),totalStock:Number(productUpdate[0].stock)});
      }
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.stock_transfer.dispatched",entityType:"branch_stock_transfer",entityId:String(header[0].id),summary:"Dispatched "+transferNo,afterData:{sourceBranchId,destinationBranchId,items:prepared}});
      return { transfer: header[0], stockChanges };
    });
    return NextResponse.json(transfer, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error?error.message:"Could not dispatch stock transfer." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body=await request.json(), transferId=String(body.transferId||""), decision=String(body.decision||"");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(transferId) || !["received","rejected"].includes(decision)) {
      return NextResponse.json({error:"Choose a valid transfer and receive/reject decision."},{status:400});
    }
    const result=await db().begin(async tx=>{
      const rows=await tx`SELECT id,transfer_no,status,source_branch_id,destination_branch_id FROM branch_stock_transfers WHERE id=${transferId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
      if(!rows.length)return {kind:"missing" as const};
      const transfer=rows[0];
      if(transfer.status!=="pending")return {kind:"closed" as const};
      const actor=await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
      if(session!.role==="manager" && actor[0]?.branch_id!==transfer.destination_branch_id)return {kind:"forbidden" as const};
      const items=await tx`SELECT product_id,product_name,quantity FROM branch_stock_transfer_items WHERE transfer_id=${transferId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
      for(const item of items){
        if(decision==="received"){
          await tx`INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES(${session!.tenantId},${transfer.destination_branch_id},${item.product_id},${item.quantity})
            ON CONFLICT(tenant_id,branch_id,product_id) DO UPDATE SET quantity=branch_inventory.quantity+EXCLUDED.quantity,updated_at=now()`;
        }else{
          await tx`INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES(${session!.tenantId},${transfer.source_branch_id},${item.product_id},${item.quantity})
            ON CONFLICT(tenant_id,branch_id,product_id) DO UPDATE SET quantity=branch_inventory.quantity+EXCLUDED.quantity,updated_at=now()`;
        }
        await tx`UPDATE products SET stock=stock+${item.quantity},updated_at=now() WHERE id=${item.product_id} AND tenant_id=${session!.tenantId}`;
      }
      const updated=await tx`UPDATE branch_stock_transfers SET status=${decision},received_by=${session!.userId},completed_at=now() WHERE id=${transferId} AND tenant_id=${session!.tenantId} RETURNING id,transfer_no,status,completed_at`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.stock_transfer."+decision,entityType:"branch_stock_transfer",entityId:transferId,summary:decision+" "+String(transfer.transfer_no),beforeData:{status:"pending"},afterData:{status:decision,items}});
      return {kind:"updated" as const,transfer:updated[0]};
    });
    if(result.kind==="missing")return NextResponse.json({error:"Transfer not found."},{status:404});
    if(result.kind==="closed")return NextResponse.json({error:"This transfer has already been completed."},{status:409});
    if(result.kind==="forbidden")return NextResponse.json({error:"Only the destination branch manager or Owner/Admin can receive/reject this transfer."},{status:403});
    return NextResponse.json({success:true,transfer:result.transfer});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Could not update transfer."},{status:400});}
}
