"use client";

import { useEffect, useState } from "react";

type LocationResponse = { city: string | null };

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
  const [now, setNow] = useState<Date | null>(null);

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
        if (active && data?.city) setCity(data.city);
      })
      .catch(() => {
        // Keep the header usable if the registration address is unavailable.
      });
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!now) return <span className="muted today-label">Loading time…</span>;

  return (
    <span className="muted today-label" aria-label="Registered shop location, date and India time">
      {city ? `${city} · ` : ""}{formatDate(now)} · {formatTime(now)}
    </span>
  );
}
