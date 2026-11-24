import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Siva Billing ERP", description: "Private billing, inventory and shop management system" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en-IN"><body>{children}</body></html>; }
