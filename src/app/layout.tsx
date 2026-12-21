import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import LanguageTranslator from "@/components/LanguageTranslator";

export const metadata: Metadata = { title: "Siva Billing ERP", description: "Private billing, inventory and shop management system" };

const themeBootstrap = `try { var t = localStorage.getItem("siva-erp-theme"); var b = Number(localStorage.getItem("siva-erp-surface-brightness")); document.documentElement.dataset.theme = t === "dark" ? "dark" : "light"; document.documentElement.style.setProperty("--ui-brightness", Number.isFinite(b) && b >= 20 && b <= 90 ? b + "%" : "58%"); } catch (_) { document.documentElement.dataset.theme = "light"; }`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body><ThemeProvider><LanguageTranslator />{children}</ThemeProvider></body>
    </html>
  );
}
