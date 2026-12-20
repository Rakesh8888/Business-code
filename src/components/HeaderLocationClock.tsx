"use client";

import { FormEvent, useEffect, useState } from "react";

type LocationResponse = { city: string | null; canEdit?: boolean };

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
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
      cache: "no-store"
    })
      .then(response => response.ok ? response.json() as Promise<LocationResponse> : null)
      .then(data => {
        if (active && data) {
          setCity(data.city);
          setCanEdit(data.canEdit === true);
          setCityInput(data.city || "");
        }
      })
      .catch(() => {
        // Keep the header usable if the registration address is unavailable.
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: cityInput })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not save the shop city.");
      setCity(data.city);
      setEditing(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the shop city.");
    } finally {
      setSaving(false);
    }
  }

  if (!now) return <span className="muted today-label">Loading time…</span>;

  return (
    <span className="muted today-label" aria-label="Registered shop location, date and India time">
      {city ? `${city} · ` : ""}
      {formatDate(now)} · {formatTime(now)}
      {canEdit && !editing && (
        <button type="button" className="secondary" style={{ marginLeft: 8, padding: "4px 8px", minHeight: 30, fontSize: 12 }} onClick={() => { setCityInput(city || ""); setError(""); setEditing(true); }}>
          {city ? "Edit city" : "Add city"}
        </button>
      )}
      {editing && (
        <form onSubmit={saveCity} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 8 }}>
          <input className="field" aria-label="Shop town or city" placeholder="Town / City" value={cityInput} onChange={event => setCityInput(event.target.value)} maxLength={80} required style={{ width: 130, minHeight: 34, padding: "4px 8px" }} />
          <button type="submit" className="action" disabled={saving || !cityInput.trim()} style={{ minHeight: 34, padding: "4px 8px", fontSize: 12 }}>{saving ? "Saving…" : "Save"}</button>
          <button type="button" className="secondary" disabled={saving} onClick={() => { setEditing(false); setError(""); }} style={{ minHeight: 34, padding: "4px 8px", fontSize: 12 }}>Cancel</button>
        </form>
      )}
      {error && <span role="alert" className="error" style={{ display: "block" }}>{error}</span>}
    </span>
  );
}
