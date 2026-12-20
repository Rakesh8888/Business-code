import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";
const categories = new Set(["billing", "inventory", "cashier", "login", "reports", "other"]);
const severities = new Set(["low", "normal", "high", "critical"]);

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = await db()`SELECT b.id, b.title, b.description, b.category, b.severity, b.status,
    b.app_version AS "appVersion", b.page_path AS "pagePath",
    b.created_at AS "createdAt", b.updated_at AS "updatedAt"
    FROM bug_reports b WHERE b.tenant_id=${session!.tenantId}
    AND (b.reporter_user_id=${session!.userId} OR ${["owner","admin"].includes(session!.role)})
    ORDER BY b.created_at DESC LIMIT 100`;
  return NextResponse.json({ reports: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  try {
    const body = await request.json();
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const category = String(body.category || "other");
    const severity = String(body.severity || "normal");
    const appVersion = body.appVersion == null ? null : String(body.appVersion).slice(0, 40);
    const pagePath = body.pagePath == null ? null : String(body.pagePath).slice(0, 180);
    if (title.length < 5 || title.length > 160 || description.length < 10 || description.length > 5000)
      return NextResponse.json({ error: "Enter a title (5–160 characters) and description (10–5,000 characters)." }, { status: 400 });
    if (!categories.has(category) || !severities.has(severity))
      return NextResponse.json({ error: "Choose a valid category and severity." }, { status: 400 });
    if (pagePath && (!pagePath.startsWith("/") || pagePath.startsWith("//")))
      return NextResponse.json({ error: "Invalid affected page." }, { status: 400 });
    const result = await db().begin(async tx => {
      const rows = await tx`INSERT INTO bug_reports
        (tenant_id, reporter_user_id, title, description, category, severity, app_version, page_path)
        VALUES (${session!.tenantId}, ${session!.userId}, ${title}, ${description}, ${category}, ${severity}, ${appVersion}, ${pagePath})
        RETURNING id, title, status, severity, created_at AS "createdAt"`;
      const report = rows[0];
      await tx`INSERT INTO bug_report_events (tenant_id, bug_report_id, actor_user_id, event_type)
        VALUES (${session!.tenantId}, ${report.id}, ${session!.userId}, 'created')`;
      return report;
    });
    return NextResponse.json({ report: result }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not submit bug report." }, { status: 400 });
  }
}
