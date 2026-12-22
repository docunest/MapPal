import type { Metadata, Viewport } from "next";
import "@/domains/kino/ui/kino.css";
import { APP_VERSION } from "@/domains/kino";

// Kino has its own device links (domains/kino/infrastructure/links.ts); proxy.ts lets /kino through.
export const metadata: Metadata = {
  title: "Kino",
  description: "Films and series",
  // No manifest: iPhone then saves the current address (/kino?t=…) as the Home Screen start page.
  manifest: null,
  appleWebApp: { capable: true, title: "Kino", statusBarStyle: "black-translucent" },
  other: { "apple-mobile-web-app-capable": "yes", "app-version": APP_VERSION },
  icons: { icon: "/app-icons/kino-192.png", apple: "/app-icons/kino-180.png" },
  robots: { index: false, follow: false },
  referrer: "no-referrer", // the link holds the device key; it must not reach the video host
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#101114" };

export default function KinoLayout({ children }: LayoutProps<"/kino">) {
  return <div className="kino">{children}</div>;
}
