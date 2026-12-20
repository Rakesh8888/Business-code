"use client";

import { FormEvent, useEffect, useState } from "react";

type LocationResponse = { city: string | null; canEdit?: boolean };

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(value);
}

function formatTime(value: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  }).format(value);
}

export default function HeaderLocationClock() {
  const [city, setCity] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [editing, setEditing] = useState(false);
  const [cityInput, setCityInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const update = () => setNow(new Date());
    update();
    const timer = window.setInterval(update, 1000);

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
        // Date and time remain visible if the registered address cannot be loaded.
      });

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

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
      setCity(data.city || null);
      setEditing(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the shop city.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="header-location-clock" aria-label="Shop location, date and India time">
      <div className="header-location-line">
        <span className="header-city" aria-live="polite">
          {city || (now ? "Shop city unavailable" : "Loading shop location…")}
        </span>
        {now ? (
          <time className="header-date-time" dateTime={now.toISOString()}>
            <span>{formatDate(now)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTime(now)}</span>
          </time>
        ) : (
          <span className="header-date-time" role="status">Date and time loading…</span>
        )}
        {canEdit && !editing && (
          <button
            type="button"
            className="secondary header-city-edit"
            onClick={() => { setCityInput(city || ""); setError(""); setEditing(true); }}
          >
            {city ? "Edit city" : "Add city"}
          </button>
        )}
      </div>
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
