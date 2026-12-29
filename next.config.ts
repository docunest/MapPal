import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The service worker must never be served stale (public/sw.js).
  // Play console: static pages in public/play (also copied into the Ponas tablet app).
  async rewrites() {
    return [
      { source: "/play", destination: "/play/index.html" },
      // Hike map: plain files too (public/hike), the same ones the Z1's hike app carries.
      { source: "/hike", destination: "/hike/index.html" },
    ];
  },
  async headers() {
    return [
      // The hike page's own service worker (public/hike/sw.js) also covers /hike without the slash.
      { source: "/hike/sw.js", headers: [{ key: "Service-Worker-Allowed", value: "/hike" }, { key: "Cache-Control", value: "no-cache" }] },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        source: "/play/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
