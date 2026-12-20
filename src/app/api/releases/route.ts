import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const isAdmin = ["owner", "admin"].includes(session!.role);
  const releases = isAdmin
    ? await db()`SELECT id, version, channel, title, release_notes AS "releaseNotes",
        commit_sha AS "commitSha", published_at AS "publishedAt"
        FROM erp_releases WHERE tenant_id=${session!.tenantId}
        ORDER BY published_at DESC LIMIT 50`
    : await db()`SELECT id, version, channel, title, release_notes AS "releaseNotes",
        commit_sha AS "commitSha", published_at AS "publishedAt"
        FROM erp_releases WHERE tenant_id=${session!.tenantId} AND channel='stable'
        ORDER BY published_at DESC LIMIT 20`;
  return NextResponse.json({ releases }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const version = String(body.version || "").trim();
    const title = String(body.title || "").trim();
    const releaseNotes = String(body.releaseNotes || "").trim();
    const commitSha = body.commitSha == null ? null : String(body.commitSha).trim();
    const channel = body.channel === "test" ? "test" : "stable";
    if (!/^v?\d{1,4}\.\d{1,4}\.\d{1,4}([-.][a-zA-Z0-9.-]{1,20})?$/.test(version) ||
      title.length < 3 || title.length > 160 || releaseNotes.length < 5 || releaseNotes.length > 4000 ||
      (commitSha && !/^[a-f0-9]{7,40}$/i.test(commitSha))) {
      return NextResponse.json({ error: "Enter a valid version, title, release notes, and optional commit SHA." }, { status: 400 });
    }
    const rows = await db()`INSERT INTO erp_releases
      (tenant_id, version, channel, title, release_notes, commit_sha, published_by)
      VALUES (${session!.tenantId}, ${version}, ${channel}, ${title}, ${releaseNotes}, ${commitSha}, ${session!.userId})
      RETURNING id, version, channel, title, published_at AS "publishedAt"`;
    return NextResponse.json({ release: rows[0] }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not publish release notice. Check for a duplicate version." }, { status: 400 });
  }
}
