import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";
const phonePattern = /^\+[1-9]\d{7,14}$/;

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  if (!["owner", "admin"].includes(session!.role)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  const rows = await db().unsafe(
    'SELECT id, full_name AS "fullName", phone, role, active, created_at AS "createdAt" FROM users WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200',
    [session!.tenantId]
  );
  return NextResponse.json({ staff: rows });
}

export async function POST(request: NextRequest) {
  const { session, response } = await requireSession();
  if (response) return response;
  if (!["owner", "admin"].includes(session!.role)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  try {
    const body = await request.json();
    const fullName = String(body.fullName || "").trim().slice(0, 120);
    const phone = String(body.phone || "").trim();
    const role = String(body.role || "cashier");
    if (!fullName || !phonePattern.test(phone)) {
      return NextResponse.json({ error: "Enter staff name and mobile number with country code." }, { status: 400 });
    }
    if (!["admin", "manager", "cashier"].includes(role)) {
      return NextResponse.json({ error: "Choose a valid staff role." }, { status: 400 });
    }
    if (session!.role === "admin" && role === "admin") {
      return NextResponse.json({ error: "An admin cannot create another admin account." }, { status: 403 });
    }
    const rows = await db().unsafe(
      'INSERT INTO users(tenant_id, email, full_name, phone, password_hash, role, active) VALUES($1,NULL,$2,$3,NULL,$4,true) RETURNING id, full_name AS "fullName", phone, role, active, created_at AS "createdAt"',
      [session!.tenantId, fullName, phone, role]
    );
    return NextResponse.json({ staff: rows[0] }, { status: 201 });
  } catch (error) {
    const message = String(error);
    return NextResponse.json({ error: message.includes("unique") ? "This mobile number is already registered." : "Could not create staff account." }, { status: 400 });
  }
}
