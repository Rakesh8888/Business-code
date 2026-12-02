import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+[1-9]\d{7,14}$/;

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  if (!["owner", "admin"].includes(session!.role)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  const rows = await db().unsafe(
    'SELECT id, email, full_name AS "fullName", phone, role, active, created_at AS "createdAt" FROM users WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200',
    [session!.tenantId]
  );
  return NextResponse.json({ staff: rows });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  if (!["owner", "admin"].includes(session!.role)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  try {
    const body = await request.json();
    const fullName = String(body.fullName || "").trim().slice(0, 120);
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim() || null;
    const password = typeof body.password === "string" ? body.password : "";
    const role = String(body.role || "cashier");
    if (!fullName || !emailPattern.test(email) || email.length > 254 || password.length < 10 || password.length > 128) {
      return NextResponse.json({ error: "Enter staff name, valid email and a password of at least 10 characters." }, { status: 400 });
    }
    if (phone && !phonePattern.test(phone)) {
      return NextResponse.json({ error: "If provided, mobile number must include country code, e.g. +919876543210." }, { status: 400 });
    }
    if (!["admin", "manager", "cashier"].includes(role)) {
      return NextResponse.json({ error: "Choose a valid staff role." }, { status: 400 });
    }
    if (session!.role === "admin" && role === "admin") {
      return NextResponse.json({ error: "An admin cannot create another admin account." }, { status: 403 });
    }
    const passwordHash = await hashPassword(password);
    const created = await db().begin(async tx => {
      const rows = await tx.unsafe(
        'INSERT INTO users(tenant_id, email, full_name, phone, password_hash, role, active) VALUES($1,$2,$3,$4,$5,$6,true) RETURNING id, email, full_name AS "fullName", phone, role, active, created_at AS "createdAt"',
        [session!.tenantId, email, fullName, phone, passwordHash, role]
      );
      await tx.unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details) VALUES ($1,$2,'staff.created','success',$3::jsonb)",
        [session!.tenantId, session!.userId, JSON.stringify({ staffUserId: rows[0].id, assignedRole: role })]
      );
      return rows[0];
    });
    return NextResponse.json({ staff: created }, { status: 201 });
  } catch (error) {
    const message = String(error);
    return NextResponse.json({ error: message.includes("unique") ? "This email address or mobile number is already registered." : "Could not create staff account." }, { status: 400 });
  }
}
