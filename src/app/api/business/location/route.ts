import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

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
  const parts = address
    .split(",")
    .map(part => part.replace(/\b\d{6}(?:-\d{4})?\b/g, "").trim().replace(/^[,\s-]+|[,\s-]+$/g, ""))
    .filter(Boolean);
  const candidates = parts.filter(part => {
    const normalized = part.toLowerCase().replace(/\s+/g, " ");
    return !/^\d+$/.test(normalized)
      && !/^(india|bharat)$/i.test(normalized)
      && !indianStates.has(normalized)
      && !/^(district|dist\.?|mandal|taluk|taluka)$/i.test(normalized);
  });
  return candidates.length ? candidates[candidates.length - 1].slice(0, 80) : null;
}

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = await db()`SELECT address FROM tenants WHERE id = ${session!.tenantId} LIMIT 1`;
  return NextResponse.json(
    {
      city: cityFromRegisteredAddress(rows[0]?.address),
      canEdit: ["owner", "admin", "manager"].includes(session!.role)
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  if (!["owner", "admin", "manager"].includes(session!.role)) {
    return NextResponse.json({ error: "Only shop administrators can update the registered shop city." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const city = typeof body.city === "string" ? body.city.trim().replace(/\s+/g, " ") : "";
    if (!city || city.length > 80 || /[,\n\r]/.test(city) || !/[\p{L}]/u.test(city)) {
      return NextResponse.json({ error: "Enter a valid town or city name (up to 80 characters)." }, { status: 400 });
    }

    const updated = await db().begin(async tx => {
      const rows = await tx`SELECT address FROM tenants WHERE id = ${session!.tenantId} FOR UPDATE`;
      if (!rows[0]) return false;
      const existingAddress = typeof rows[0].address === "string" ? rows[0].address.trim() : "";
      const existingCity = cityFromRegisteredAddress(existingAddress);
      const parts = existingAddress.split(",").map((part: string) => part.trim()).filter(Boolean);
      const cityIndex = existingCity ? parts.findIndex((part: string) => part.toLowerCase() === existingCity.toLowerCase()) : -1;
      if (cityIndex >= 0) parts[cityIndex] = city;
      else parts.push(city);
      const updatedAddress = parts.join(", ");
      await tx`UPDATE tenants SET address = ${updatedAddress} WHERE id = ${session!.tenantId}`;
      return true;
    });
    if (!updated) return NextResponse.json({ error: "Shop registration was not found." }, { status: 404 });
    return NextResponse.json({ success: true, city }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not save the shop city. Please try again." }, { status: 500 });
  }
}
