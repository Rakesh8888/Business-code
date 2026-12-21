import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PhotonFeature = {
  properties?: {
    name?: string; city?: string; town?: string; village?: string;
    municipality?: string; suburb?: string; locality?: string;
    district?: string; county?: string; state?: string; country?: string;
    osm_key?: string; osm_value?: string;
  };
};

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 100);
  }
  return null;
}

async function lookupTimeZone(latitude: number, longitude: number): Promise<string | null> {
  try {
    const url = new URL("https://timeapi.io/api/TimeZone/coordinate");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) return null;
    const data = await response.json() as { timeZone?: unknown; timeZoneId?: unknown; ianaTimeId?: unknown };
    const zone = firstText(data.timeZone, data.timeZoneId, data.ianaTimeId);
    if (!zone) return null;
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return zone;
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { response } = await requireSession();
  if (response) return response;

  let latitude: number;
  let longitude: number;
  try {
    const body = await request.json();
    latitude = Number(body.latitude);
    longitude = Number(body.longitude);
  } catch {
    return NextResponse.json({ error: "GPS coordinates were not received. Tap Find my location and try again." }, { status: 400 });
  }

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return NextResponse.json({ error: "The GPS coordinates are invalid. Please try again." }, { status: 400 });
  }

  try {
    const url = new URL("https://photon.komoot.io/reverse");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("lang", "en");
    url.searchParams.set("limit", "1");

    const [geocodeResponse, timeZone] = await Promise.all([
      fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/geo+json, application/json",
          "User-Agent": "SivaBillingERP/1.0 (one-time reverse geocoding)"
        },
        cache: "no-store",
        signal: AbortSignal.timeout(9000)
      }),
      lookupTimeZone(latitude, longitude)
    ]);

    if (geocodeResponse.status === 429) {
      return NextResponse.json({ error: "The location lookup service is busy. Wait a few seconds and try again." }, { status: 503 });
    }
    if (!geocodeResponse.ok) {
      return NextResponse.json({ error: "The town lookup service is temporarily unavailable. Please try again." }, { status: 502 });
    }

    const result = await geocodeResponse.json() as { features?: PhotonFeature[] };
    const properties = result.features?.[0]?.properties;
    if (!properties) {
      return NextResponse.json({ error: "GPS was received, but no nearby town could be identified. Move to an open area and try again." }, { status: 404 });
    }

    const placeType = (properties.osm_value || "").toLowerCase();
    const namedPlace = properties.osm_key === "place"
      && ["city", "town", "village", "hamlet", "suburb", "municipality"].includes(placeType)
      ? properties.name
      : null;
    const town = firstText(
      properties.town, properties.city, properties.village, properties.municipality,
      properties.locality, properties.suburb, namedPlace, properties.district, properties.county
    );

    if (!town) {
      return NextResponse.json({ error: "GPS is working, but map data has no town name for this area yet. Try again after moving closer to a populated place." }, { status: 404 });
    }

    const area = firstText(properties.district, properties.county, properties.state, properties.country);
    return NextResponse.json(
      { town, area: area && area.toLowerCase() !== town.toLowerCase() ? area : null, timeZone },
      { headers: { "Cache-Control": "no-store, max-age=0", "Vary": "Cookie" } }
    );
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json(
      { error: timedOut
        ? "Town lookup timed out. Check your internet connection and try again."
        : "Could not contact the town lookup service. Check your internet connection and try again." },
      { status: 502 }
    );
  }
}
