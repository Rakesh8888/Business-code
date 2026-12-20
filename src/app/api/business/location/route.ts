import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";

const indianStates = new Set([
  "andhra pradesh", "arunachal pradesh", "assam", "bihar", "chhattisgarh",
  "goa", "gujarat", "haryana", "himachal pradesh", "jharkhand", "karnataka",
  "kerala", "madhya pradesh", "maharashtra", "manipur", "meghalaya", "mizoram",
  "nagaland", "odisha", "punjab", "rajasthan", "sikkim", "tamil nadu",
  "telangana", "tripura", "uttar pradesh", "uttarakhand", "west bengal",
  "andaman and nicobar islands", "chandigarh", "dadra and nagar haveli",
  "delhi", "jammu and kashmir", "ladakh", "lakshadweep", "puducherry"
]);

function cityFromRegisteredAddress(address: unknown): string | null {
  if (typeof address !== "string" || !address.trim()) return null;
  const parts = address.split(",").map(part => part.trim()).filter(Boolean);
  const candidates = parts.filter(part => {
    const normalized = part.toLowerCase().replace(/\s+/g, " ");
    return !/^\d{5,6}(-\d{4})?$/.test(normalized)
      && !/^(india|bharat)$/i.test(normalized)
      && !indianStates.has(normalized)
      && !/\b\d{6}\b/.test(normalized);
  });
  return candidates.length ? candidates[candidates.length - 1].slice(0, 80) : null;
}

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = await db()`SELECT address FROM tenants WHERE id = ${session!.tenantId} LIMIT 1`;
  return NextResponse.json(
    { city: cityFromRegisteredAddress(rows[0]?.address) },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
