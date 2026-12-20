"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: {
        sitekey: string;
        action: string;
        callback: (token: string) => void;
        "expired-callback"?: () => void;
        "error-callback"?: () => void;
        theme?: "auto" | "light" | "dark";
      }) => string;
      remove: (widgetId: string) => void;
    };
  }
}

type Status = "loading" | "ready" | "verified" | "error";

export default function Turnstile({ onVerify, resetKey, action = "login" }: { onVerify: (token: string) => void; resetKey: number; action?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onVerify);
  const [status, setStatus] = useState<Status>("loading");
  const [retryKey, setRetryKey] = useState(0);
  callback.current = onVerify;

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let script: HTMLScriptElement | null = null;

    const fail = () => {
      if (cancelled) return;
      setStatus("error");
      callback.current("");
    };

    const mount = () => {
      if (cancelled || !container.current) return;
      if (!window.turnstile) {
        fail();
        return;
      }
      try {
        widgetId = window.turnstile.render(container.current, {
          sitekey: (window as Window & { __sivaTurnstileSiteKey?: string }).__sivaTurnstileSiteKey || "",
          action,
          theme: "auto",
          callback: token => {
            if (cancelled) return;
            setStatus("verified");
            callback.current(token);
          },
          "expired-callback": () => {
            if (cancelled) return;
            setStatus("ready");
            callback.current("");
          },
          "error-callback": fail
        });
        setStatus("ready");
      } catch {
        fail();
      }
    };

    const initialise = async () => {
      setStatus("loading");
      callback.current("");
      try {
        const response = await fetch("/api/config/turnstile", { cache: "no-store" });
        if (!response.ok) throw new Error("Security verification configuration unavailable");
        const config = await response.json() as { siteKey?: string };
        if (cancelled || !config.siteKey || !container.current) throw new Error("Security verification is not configured");
        (window as Window & { __sivaTurnstileSiteKey?: string }).__sivaTurnstileSiteKey = config.siteKey;

        if (window.turnstile) {
          mount();
          return;
        }

        script = document.querySelector<HTMLScriptElement>('script[data-turnstile="true"]');
        if (script) {
          script.remove();
          script = null;
        }
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.turnstile = "true";
        script.onload = mount;
        script.onerror = fail;
        document.head.appendChild(script);
        timeoutId = setTimeout(() => {
          if (!window.turnstile) fail();
        }, 15000);
      } catch {
        fail();
      }
    };

    void initialise();
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [resetKey, retryKey, action]);

  return (
    <div className="turnstile-container" aria-label="Security verification">
      <div ref={container} />
      {status === "loading" && <p className="muted small" role="status">Loading security verification…</p>}
      {status === "ready" && <p className="muted small" role="status">Complete the Cloudflare security check to send your OTP.</p>}
      {status === "verified" && <p className="muted small" role="status">Security check completed.</p>}
      {status === "error" && (
        <div role="alert">
          <p className="error small">Security verification could not load. Check your internet connection and try again.</p>
          <button type="button" className="secondary" onClick={() => setRetryKey(value => value + 1)}>Reload security check</button>
        </div>
      )}
    </div>
  );
}
