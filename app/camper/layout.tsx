import type { Metadata } from "next";

// Own icon and Home Screen name (owner 2026-11-20: each app has a unique icon).
// Own manifest (not MapPal's, which would open "/", the login): start page /camper,
// standalone, so iPhone allows alarm notifications for the Home Screen app.
export const metadata: Metadata = {
  title: "Camper",
  description: "Camper status and controls",
  manifest: "/camper/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Camper", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/app-icons/camper-32.png", sizes: "32x32", type: "image/png" },
      { url: "/app-icons/camper-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/app-icons/camper-180.png",
  },
};

export default function CamperLayout({ children }: LayoutProps<"/camper">) {
  return children;
}
