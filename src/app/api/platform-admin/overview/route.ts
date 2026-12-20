import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const { response } = await requireSession({ platformAdmin: true });
  if (response) return response;

  const [businesses, reports, releases, openBugReportCount] = await Promise.all([
    db()`SELECT t.id, t.name, t.slug, t.created_at AS "createdAt",
      count(b.id)::int AS "bugReportCount",
      count(b.id) FILTER (WHERE b.status IN ('new','reopened','triaged','in_progress'))::int AS "openBugCount"
      FROM tenants t LEFT JOIN bug_reports b ON b.tenant_id=t.id
      GROUP BY t.id, t.name, t.slug, t.created_at ORDER BY t.created_at DESC LIMIT 500`,
    db()`SELECT b.id, b.tenant_id AS "tenantId", t.name AS "businessName",
      b.title, b.category, b.severity, b.status, b.app_version AS "appVersion",
      b.created_at AS "createdAt", b.updated_at AS "updatedAt"
      FROM bug_reports b JOIN tenants t ON t.id=b.tenant_id
      ORDER BY CASE b.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
      b.created_at DESC LIMIT 200`,
    db()`SELECT r.id, r.version, r.channel, r.title, r.release_notes AS "releaseNotes",
      r.commit_sha AS "commitSha", r.published_at AS "publishedAt", t.name AS "businessName"
      FROM erp_releases r JOIN tenants t ON t.id=r.tenant_id
      ORDER BY r.published_at DESC LIMIT 100`,
    db()`SELECT count(*)::int AS total FROM bug_reports
      WHERE status IN ('new', 'reopened', 'triaged', 'in_progress')`
  ]);

  const openBugReports = Number(openBugReportCount[0]?.total ?? 0);

  return NextResponse.json(
    {
      businesses,
      reports,
      releases,
      totals: {
        businesses: businesses.length,
        bugReports: reports.length,
        openBugReports
      }
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
