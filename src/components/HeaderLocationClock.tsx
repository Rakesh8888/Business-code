"use client";

import { useEffect, useState } from "react";

type LocationResponse = { city: string | null };

function formatDate(value: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, day: "2-digit", month: "short", year: "numeric" }).format(value);
}

function formatTime(value: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value);
}

function formatTimeZone(value: Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" }).formatToParts(value).find(part => part.type === "timeZoneName")?.value || timeZone;
}

export default function HeaderLocationClock() {
  const [city, setCity] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [timeZone, setTimeZone] = useState("UTC");
  const [locale, setLocale] = useState("en-IN");

  useEffect(() => {
    let active = true;
    const update = () => setNow(new Date());
    setLocale(navigator.language || "en-IN");
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    update();
    const timer = window.setInterval(update, 1000);

    fetch("/api/business/registered-town", {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    })
      .then(async response => {
        if (!response.ok) return null;
        return await response.json() as LocationResponse;
      })
      .then(data => {
        if (active && data) setCity(data.city?.trim() || null);
      })
      .catch(() => {
        // The clock remains usable if the registered town lookup is unavailable.
      });

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="header-location-clock" aria-label="Registered shop town, local date, time and time zone">
      <div className="header-location-line">
        {city && <span className="header-city">{city}</span>}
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
      </div>
    </div>
  );
}
