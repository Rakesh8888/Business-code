import {NextRequest,NextResponse} from "next/server";
import {db} from "@/lib/db";import {requireSession,requireSameOrigin} from "@/lib/http";
import { requireFeature } from "@/lib/features";
export const runtime="nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function GET(){const {session,response}=await requireSession({roles:["owner","admin","manager"]});if(response)return response;const disabled=await requireFeature(session!.tenantId,"purchases");if(disabled)return disabled;const rows=await db()`SELECT id,name,phone,email,address,created_at FROM suppliers WHERE tenant_id=${session!.tenantId} ORDER BY name LIMIT 500`;return NextResponse.json({suppliers:rows},{headers:{"Cache-Control":"no-store","Vary":"Cookie"}});}
export async function POST(request:NextRequest){
  const originError = requireSameOrigin(request);
  if (originError) return originError;const {session,response}=await requireSession();if(response)return response;if(!["owner","admin","manager"].includes(session!.role))return NextResponse.json({error:"Permission denied."},{status:403});const disabled=await requireFeature(session!.tenantId,"purchases");if(disabled)return disabled;const b=await request.json(),name=String(b.name||"").trim();if(!name)return NextResponse.json({error:"Supplier name is required."},{status:400});const rows=await db()`INSERT INTO suppliers(tenant_id,name,phone,email,address) VALUES(${session!.tenantId},${name},${b.phone||null},${b.email||null},${b.address||null}) RETURNING id,name,phone,email,address`;return NextResponse.json({supplier:rows[0]},{status:201});}
