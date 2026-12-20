import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Siva Global Admin",
  description: "Private platform administration portal",
  manifest: "/platform-admin/manifest.webmanifest",
  applicationName: "Siva Global Admin",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Siva Global Admin", statusBarStyle: "default" },
  icons: { icon: "/platform-admin/icon.svg", apple: "/platform-admin/icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#101827" };

export default function PlatformAdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
