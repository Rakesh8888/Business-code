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

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!turnstileScriptPromise) {
    turnstileScriptPromise = new Promise<void>((resolve, reject) => {
      let script = document.querySelector<HTMLScriptElement>('script[data-turnstile="true"]');
      const createScript = !script;
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.turnstile = "true";
      }
      const onLoad = () => {
        if (window.turnstile) {
          script?.setAttribute("data-loaded", "true");
          resolve();
        } else {
          reject(new Error("Cloudflare verification script loaded without its API."));
        }
      };
      const onError = () => {
        script?.remove();
        reject(new Error("Cloudflare verification script was blocked or could not be downloaded."));
      };
      script.addEventListener("load", onLoad, { once: true });
      script.addEventListener("error", onError, { once: true });
      if (script.dataset.loaded === "true") onLoad();
      if (createScript) document.head.appendChild(script);
    }).catch(error => {
      turnstileScriptPromise = null;
      throw error;
    });
  }
  return turnstileScriptPromise;
}

export default function Turnstile({ onVerify, resetKey, action = "login" }: { onVerify: (token: string) => void; resetKey: number; action?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onVerify);
  const [status, setStatus] = useState<Status>("loading");
  const [retryKey, setRetryKey] = useState(0);
  const [errorMessage, setErrorMessage] = useState("Security verification could not load. Check your internet connection and try again.");
  callback.current = onVerify;

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let siteKey = "";

    const fail = (message = "Cloudflare security verification failed. Reload the check and try again.") => {
      if (cancelled) return;
      setErrorMessage(message);
      setStatus("error");
      callback.current("");
    };

    const mount = () => {
      if (cancelled || !container.current) return;
      if (!window.turnstile) {
        fail("Cloudflare verification script is unavailable. Check the connection and reload the check.");
        return;
      }
      try {
        widgetId = window.turnstile.render(container.current, {
          sitekey: siteKey,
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
          "error-callback": () => fail("Cloudflare could not complete the security check. Reload it or check the site's Turnstile settings.")
        });
        setStatus("ready");
      } catch {
        fail("Cloudflare could not initialize the security check. Check the Test Worker's Turnstile site-key configuration.");
      }
    };

    const initialise = async () => {
      setStatus("loading");
      setErrorMessage("Security verification could not load. Check your internet connection and try again.");
      callback.current("");
      try {
        const response = await fetch("/api/config/turnstile", { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to retrieve security verification settings from the server.");
        const config = await response.json() as { siteKey?: string };
        if (cancelled) return;
        if (!config.siteKey?.trim()) {
          fail("Cloudflare Turnstile site key is missing from the Test Worker configuration. An administrator must configure NEXT_PUBLIC_TURNSTILE_SITE_KEY.");
          return;
        }
        if (!container.current) return;
        siteKey = config.siteKey.trim();

        if (!window.turnstile) {
          const timeout = new Promise<never>((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error("Cloudflare verification script timed out. Check the network or content blocker.")), 15000);
          });
          await Promise.race([loadTurnstileScript(), timeout]);
          if (timeoutId) clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        mount();
      } catch (error) {
        if (timeoutId) clearTimeout(timeoutId);
        fail(error instanceof Error ? error.message : "Security verification settings could not be loaded.");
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
      {status === "ready" && <p className="muted small" role="status">Complete the Cloudflare security check before signing in.</p>}
      {status === "verified" && <p className="muted small" role="status">Security check completed.</p>}
      {status === "error" && (
        <div role="alert">
          <p className="error small">{errorMessage}</p>
          <button type="button" className="secondary" onClick={() => setRetryKey(value => value + 1)}>Reload security check</button>
        </div>
      )}
    </div>
  );
}
