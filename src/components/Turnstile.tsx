"use client";

import { useEffect, useRef } from "react";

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

export default function Turnstile({ onVerify, resetKey, action = "login" }: { onVerify: (token: string) => void; resetKey: number; action?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onVerify);
  callback.current = onVerify;

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;

    const render = async () => {
      try {
        const configResponse = await fetch("/api/config/turnstile", { cache: "no-store" });
        if (!configResponse.ok) return;
        const config = await configResponse.json() as { siteKey?: string };
        if (cancelled || !config.siteKey || !container.current) return;

        const mount = () => {
          if (cancelled || !window.turnstile || !container.current || widgetId) return;
          widgetId = window.turnstile.render(container.current, {
            sitekey: config.siteKey!,
            action,
            theme: "auto",
            callback: token => callback.current(token),
            "expired-callback": () => callback.current(""),
            "error-callback": () => callback.current("")
          });
        };

        if (window.turnstile) {
          mount();
          return;
        }

        const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile="true"]');
        if (existing) {
          existing.addEventListener("load", mount, { once: true });
        } else {
          const script = document.createElement("script");
          script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
          script.async = true;
          script.defer = true;
          script.dataset.turnstile = "true";
          script.addEventListener("load", mount, { once: true });
          document.head.appendChild(script);
        }
      } catch {
        callback.current("");
      }
    };

    void render();
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [resetKey]);

  return <div ref={container} aria-label="Security verification" />;
}
