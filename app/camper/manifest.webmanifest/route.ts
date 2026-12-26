// The Camper Home Screen app's own manifest: opens /camper (not MapPal's "/"), and
// lets iPhone send it notifications (camper alarms need a standalone Home Screen app).

export async function GET() {
  return new Response(
    JSON.stringify({
      name: "Camper",
      short_name: "Camper",
      start_url: "/camper",
      scope: "/camper",
      display: "standalone",
      background_color: "#0A0C0F",
      theme_color: "#0A0C0F",
      icons: [
        { src: "/app-icons/camper-192.png", sizes: "192x192", type: "image/png" },
        { src: "/app-icons/camper-180.png", sizes: "180x180", type: "image/png" },
      ],
    }),
    { headers: { "content-type": "application/manifest+json" } },
  );
}
