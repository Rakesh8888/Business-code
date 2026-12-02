import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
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
 const rows=await db()`UPDATE products SET name=${name},selling_price=${price},stock=${stock},tax_rate=${tax},updated_at=now() WHERE id=${id} AND tenant_id=${session!.tenantId} AND active=true RETURNING id,name,sku,selling_price,stock`;
 if(!rows.length)return NextResponse.json({error:"Product not found."},{status:404});
 return NextResponse.json({product:rows[0]});
}
export async function DELETE(_request:NextRequest,context:Ctx){
 const originError = requireSameOrigin(_request); if(originError)return originError;
 const {session,response}=await requireSession();if(response)return response;
 if(!["owner","admin"].includes(session!.role))return NextResponse.json({error:"Permission denied."},{status:403});
 const {id}=await context.params;
 const rows=await db()`UPDATE products SET active=false,updated_at=now() WHERE id=${id} AND tenant_id=${session!.tenantId} RETURNING id`;
 return rows.length?NextResponse.json({success:true}):NextResponse.json({error:"Product not found."},{status:404});
}
