"use client";

import { FormEvent, useEffect, useState } from "react";

type LocationResponse = { city: string | null; canEdit?: boolean };
type ReverseLocationResponse = { town: string; area?: string | null; timeZone?: string | null; source?: string };

function formatDate(value: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, day: "2-digit", month: "short", year: "numeric" }).format(value);
}

function formatTime(value: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value);
}

function formatTimeZone(value: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" }).formatToParts(value).find(part => part.type === "timeZoneName")?.value || timeZone;
}

function geolocationError(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission is blocked. Allow location access for this site in your browser settings, then try again.";
  }
  if (error.code === error.POSITION_UNAVAILABLE) {
    return "Your device could not get a GPS location. Turn on device Location and try outdoors or near a window.";
  }
  if (error.code === error.TIMEOUT) {
    return "GPS is taking too long. Keep Location on and try again.";
  }
  return "Could not read your device location. Please try again.";
}

export default function HeaderLocationClock() {
  const [city, setCity] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [timeZone, setTimeZone] = useState("UTC");
  const [locale, setLocale] = useState("en-IN");
  const [editing, setEditing] = useState(false);
  const [cityInput, setCityInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [nearbyTown, setNearbyTown] = useState<string | null>(null);
  const [nearbyArea, setNearbyArea] = useState<string | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [findingLocation, setFindingLocation] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");

  useEffect(() => {
    let active = true;
    const update = () => setNow(new Date());
    setLocale(navigator.language || "en-IN");
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    update();
    const timer = window.setInterval(update, 1000);

    // Detect the device town on page load. Previously granted browser permission
    // allows automatic lookup; otherwise the browser presents its permission prompt.
    findMyLocation();

    fetch("/api/business/location", {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    })
      .then(async response => {
        if (!response.ok) return null;
        return await response.json() as LocationResponse;
      })
      .then(data => {
        if (active && data) {
          setCity(data.city?.trim() || null);
          setCanEdit(data.canEdit === true);
          setCityInput(data.city || "");
        }
      })
      .catch(() => {
        // The clock and GPS lookup remain usable if registered-address lookup fails.
      });

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  function findMyLocation() {
    setError("");
    setLocationMessage("");
    setNearbyTown(null);
    setNearbyArea(null);
    setGpsAccuracy(null);

    if (!window.isSecureContext) {
      setLocationMessage("Location requires a secure HTTPS connection. Open the official HTTPS app address.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setLocationMessage("This browser does not support device location. Try the latest Chrome or Safari.");
      return;
    }

    setFindingLocation(true);
    setLocationMessage("Getting a precise device location… Keep device Location turned on and allow Precise Location.");
    navigator.geolocation.getCurrentPosition(
      async position => {
        try {
          setLocationMessage("Device location received. Finding the nearest town…");
          const response = await fetch("/api/business/location/reverse", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude
            })
          });
          const data = await response.json().catch(() => ({})) as Partial<ReverseLocationResponse> & { error?: string };
          if (!response.ok) throw new Error(data.error || "Could not identify a nearby town from this GPS fix.");
          if (!data.town) throw new Error("GPS worked, but no nearby town name was returned. Try again in an open area.");
          setNearbyTown(data.town);
          setNearbyArea(data.area || null);
          if (data.timeZone) setTimeZone(data.timeZone);
          setGpsAccuracy(position.coords.accuracy);
          setLocationMessage(data.timeZone
            ? "Town and time zone identified from your current GPS position."
            : "Town identified from GPS. Time zone lookup was unavailable; using the device time zone.");
        } catch (reason) {
          setLocationMessage(reason instanceof Error ? reason.message : "Could not identify the nearest town. Please try again.");
        } finally {
          setFindingLocation(false);
        }
      },
      positionError => {
        setLocationMessage(geolocationError(positionError));
        setFindingLocation(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0
      }
    );
  }

  async function saveCity(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/business/location", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ city: cityInput })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not save the shop city.");
      setCity(data.city?.trim() || null);
      setEditing(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the shop city.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="header-location-clock" aria-label="Current location, local date, time and time zone">
      <div className="header-location-line">
        <span className="header-city" aria-live="polite">
          {nearbyTown || (findingLocation ? "Detecting your town…" : "Location not available")}
        </span>
        {now ? (
          <time className="header-date-time" dateTime={now.toISOString()}>
            <span>{formatDate(now, locale, timeZone)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTime(now, locale, timeZone)}</span>
            <span className="header-timezone">{formatTimeZone(now, locale, timeZone)} · {timeZone}</span>
          </time>
        ) : (
          <span className="header-date-time" role="status">Date and time loading…</span>
        )}
        <button type="button" className="secondary header-gps-button" onClick={findMyLocation} disabled={findingLocation}>
          {findingLocation ? "Finding…" : nearbyTown ? "Refresh location" : "Enable location"}
        </button>
        {canEdit && !editing && (
          <button
            type="button"
            className="secondary header-city-edit"
            onClick={() => { setCityInput(city || ""); setError(""); setEditing(true); }}
          >
            {city ? "Edit shop city" : "Add shop city"}
          </button>
        )}
      </div>
      {nearbyTown && (
        <div className="header-gps-result" role="status" aria-live="polite">
          <strong>Current location: Near {nearbyTown}{nearbyArea ? ", " + nearbyArea : ""}</strong>
          <span>Estimated location accuracy radius: {gpsAccuracy === null ? "unknown" : gpsAccuracy < 1000 ? "about " + Math.round(gpsAccuracy) + " m" : "about " + (gpsAccuracy / 1000).toFixed(1) + " km"}.{gpsAccuracy !== null && gpsAccuracy > 5000 ? " Accuracy is low; turn on Precise Location and retry." : ""} This is your device location, not the registered shop address.</span>
        </div>
      )}
      {locationMessage && (
        <div className="header-gps-message" role="status" aria-live="polite">
          {locationMessage}
          <span className="header-gps-privacy">Your browser asks for location permission. Coordinates are used for a one-time town lookup and are not saved by this app; location is not continuously tracked.</span>
        </div>
      )}
      {editing && (
        <form className="header-city-form" onSubmit={saveCity}>
          <label className="header-city-label" htmlFor="registered-shop-city">Shop town / city</label>
          <input
            id="registered-shop-city"
            className="field"
            placeholder="Enter town or city"
            value={cityInput}
            onChange={event => setCityInput(event.target.value)}
            maxLength={80}
            required
          />
          <button type="submit" className="action" disabled={saving || !cityInput.trim()}>
            {saving ? "Saving…" : "Save"}
          </button>
          <button type="button" className="secondary" disabled={saving} onClick={() => { setEditing(false); setError(""); }}>
            Cancel
          </button>
        </form>
      )}
      {error && <span role="alert" className="error header-city-error">{error}</span>}
    </div>
  );
}
