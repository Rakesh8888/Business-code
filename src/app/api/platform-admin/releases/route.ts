import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ platformAdmin: true });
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
    const created = await db().begin(async tx => tx`
      INSERT INTO erp_releases (tenant_id, version, channel, title, release_notes, commit_sha, published_by)
      SELECT t.id, ${version}, ${channel}, ${title}, ${releaseNotes}, ${commitSha}, ${session!.userId}
      FROM tenants t
      RETURNING id
    `);
    return NextResponse.json({ success: true, publishedTo: created.length }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not broadcast release. This version may already exist for one or more businesses." }, { status: 409 });
  }
}
