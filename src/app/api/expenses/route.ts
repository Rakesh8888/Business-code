import {NextRequest,NextResponse} from "next/server";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/http";
export const runtime="nodejs";
export async function GET(request:NextRequest){
 const {session,response}=await requireSession();if(response)return response;
 const rows=await db()`SELECT id,category,amount,note,spent_on,created_at FROM expenses WHERE tenant_id=${session!.tenantId} ORDER BY spent_on DESC,created_at DESC LIMIT 200`;
 return NextResponse.json({expenses:rows});
}
export async function POST(request:NextRequest){
 const {session,response}=await requireSession();if(response)return response;
 if(!["owner","admin","manager"].includes(session!.role))return NextResponse.json({error:"Permission denied."},{status:403});
 const b=await request.json(),category=String(b.category||"").trim(),amount=Number(b.amount);
 if(!category||!Number.isFinite(amount)||amount<=0)return NextResponse.json({error:"Enter expense category and a positive amount."},{status:400});
 const rows=await db()`INSERT INTO expenses(tenant_id,category,amount,note,spent_on) VALUES(${session!.tenantId},${category},${amount},${b.note||null},${b.spentOn||new Date().toISOString().slice(0,10)}) RETURNING id,category,amount,spent_on`;
 return NextResponse.json({expense:rows[0]},{status:201});
}
