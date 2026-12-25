import {NextRequest,NextResponse} from "next/server";
import {db} from "@/lib/db";import {requireSession,requireSameOrigin} from "@/lib/http";
export const runtime="nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function GET(){const {session,response}=await requireSession();if(response)return response;const rows=await db()`SELECT id,name,phone,email,address,created_at FROM customers WHERE tenant_id=${session!.tenantId} ORDER BY name LIMIT 500`;return NextResponse.json({customers:rows},{headers:{"Cache-Control":"no-store","Vary":"Cookie"}});}
export async function POST(request:NextRequest){
  const originError = requireSameOrigin(request);
  if (originError) return originError;const {session,response}=await requireSession();if(response)return response;const b=await request.json(),name=String(b.name||"").trim();if(!name)return NextResponse.json({error:"Customer name is required."},{status:400});const rows=await db()`INSERT INTO customers(tenant_id,name,phone,email,address) VALUES(${session!.tenantId},${name},${b.phone||null},${b.email||null},${b.address||null}) RETURNING id,name,phone,email,address`;return NextResponse.json({customer:rows[0]},{status:201});}
