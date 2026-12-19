"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type Theme = "light" | "dark";
type ThemeContextValue = { theme: Theme; toggleTheme: () => void; brightness: number; setBrightness: (value: number) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = "siva-erp-theme";
const BRIGHTNESS_KEY = "siva-erp-surface-brightness";
const DEFAULT_BRIGHTNESS = 58;

function applyBrightness(value: number) {
  document.documentElement.style.setProperty("--ui-surface-white", `${value}%`);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [brightness, setBrightnessState] = useState(DEFAULT_BRIGHTNESS);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const initial: Theme = stored === "dark" ? "dark" : "light";
    const savedBrightness = Number(window.localStorage.getItem(BRIGHTNESS_KEY));
    const initialBrightness = Number.isFinite(savedBrightness) && savedBrightness >= 20 && savedBrightness <= 90
      ? savedBrightness : DEFAULT_BRIGHTNESS;
    setTheme(initial);
    setBrightnessState(initialBrightness);
    document.documentElement.dataset.theme = initial;
    applyBrightness(initialBrightness);

    const syncStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const next: Theme = event.newValue === "dark" ? "dark" : "light";
        setTheme(next);
        document.documentElement.dataset.theme = next;
      }
      if (event.key === BRIGHTNESS_KEY) {
        const parsed = Number(event.newValue);
        const next = Number.isFinite(parsed) && parsed >= 20 && parsed <= 90 ? parsed : DEFAULT_BRIGHTNESS;
        setBrightnessState(next);
        applyBrightness(next);
      }
    };
    window.addEventListener("storage", syncStorage);
    return () => window.removeEventListener("storage", syncStorage);
  }, []);

  const value = useMemo<ThemeContextValue>(() => ({
    theme,
    toggleTheme: () => {
      const next: Theme = theme === "dark" ? "light" : "dark";
      setTheme(next);
      document.documentElement.dataset.theme = next;
      window.localStorage.setItem(STORAGE_KEY, next);
    },
    brightness,
    setBrightness: (raw: number) => {
      const next = Math.max(20, Math.min(90, Math.round(raw)));
      setBrightnessState(next);
      applyBrightness(next);
      window.localStorage.setItem(BRIGHTNESS_KEY, String(next));
    },
  }), [theme, brightness]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle({ className = "secondary theme-switch" }: { className?: string }) {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("ThemeToggle must be used inside ThemeProvider");
  const dark = context.theme === "dark";
  return (
    <div className="theme-controls">
      <button
        type="button"
        className={className}
        aria-label={dark ? "Switch all pages to day mode" : "Switch all pages to night mode"}
        aria-pressed={dark}
        title={dark ? "Switch to day mode" : "Switch to night mode"}
        onClick={context.toggleTheme}
      >
        {dark ? "☀" : "☾"}
      </button>
      <details className="brightness-control">
        <summary aria-label="Adjust interface brightness" title="Adjust interface brightness">◐</summary>
        <div className="brightness-panel">
          <label htmlFor="erp-surface-brightness"><span>Interface brightness</span><span>{context.brightness}%</span></label>
          <input
            id="erp-surface-brightness"
            type="range"
            min="20"
            max="90"
            step="5"
            value={context.brightness}
            onChange={event => context.setBrightness(Number(event.target.value))}
          />
        </div>
      </details>
    </div>
  );
}
