import { auth } from "@/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const isLoginPage = req.nextUrl.pathname === "/login";
  const isAuthApi = req.nextUrl.pathname.startsWith("/api/auth");
  // Has its own secret-header auth (see app/api/admin/users/route.ts) — must
  // be reachable before any session exists, to bootstrap the first login.
  const isAdminApi = req.nextUrl.pathname.startsWith("/api/admin");
  // Public: this IS the sign-in mechanism for a magic-link token holder.
  const isMagicLogin = req.nextUrl.pathname.startsWith("/api/magic-login");
  // Public: the login screen reports missing server settings before anyone
  // can log in (names only — see app/api/health/route.ts).
  const isHealth = req.nextUrl.pathname === "/api/health";
  // Own token auth (lib/dock/auth.ts): the phone's share shortcut and the
  // car head unit can't do the login screen.
  const isDockApi = req.nextUrl.pathname.startsWith("/api/dock");
  // Camper control (lib/camper/auth.ts): the Z1 and the owner's link use a
  // token; the /camper page asks for it when there's no session.
  const isCamper = req.nextUrl.pathname.startsWith("/api/camper") || req.nextUrl.pathname === "/camper" || req.nextUrl.pathname === "/camper/manifest.webmanifest";
  // Car places on the phone with the dock token (/car#t=<token>, kept in the
  // browser): the page is only a shell, its data needs the token (/api/dock).
  const isCarPage = req.nextUrl.pathname === "/car";
  // Grocery list module (domains/grocery/infrastructure/auth.ts): family token link
  // (/grocery?t=<token>), its API and MCP connector check the token themselves.
  const isGrocery = req.nextUrl.pathname === "/grocery" || req.nextUrl.pathname.startsWith("/grocery/") || req.nextUrl.pathname.startsWith("/api/grocery/");

  // Reading game (domains/reading): the Ponas tablet posts answers and downloads content and files;
  // health is public. The summary and the word management (/reading…) stay behind the MapPal login.
  const isReading = req.nextUrl.pathname === "/api/reading/attempts" || req.nextUrl.pathname === "/api/reading/health" ||
    req.nextUrl.pathname === "/api/reading/content" || req.nextUrl.pathname.startsWith("/api/reading/media/") ||
    req.nextUrl.pathname.startsWith("/reading-seed/");   // static seed files the server reads on first start

  // Ponas kid tablet (domains/ponas): the games post their learning log and read the learning plan;
  // health is public. Stats and changing the plan check the MapPal login in the route.
  // /ponas/video.html is the tablet's video page (a shell; its list is public).
  const isPonas = req.nextUrl.pathname.startsWith("/api/ponas/") || req.nextUrl.pathname === "/ponas/video.html";

  // Z1 dictaphone (domains/dictaphone/infrastructure/auth.ts): own device token, checked by the route; health is public.
  const isDictaphone = req.nextUrl.pathname.startsWith("/api/dictaphone/");

  // Kino (domains/kino/infrastructure/links.ts): the page is a shell; its API checks the device link itself.
  const isKino = req.nextUrl.pathname === "/kino" || req.nextUrl.pathname.startsWith("/api/kino/");

  // Hike (domains/hike/infrastructure/links.ts): the page and its map files (public/hike) are a shell; its API checks the device link itself.
  const isHike = req.nextUrl.pathname === "/hike" || req.nextUrl.pathname.startsWith("/hike/") || req.nextUrl.pathname.startsWith("/api/hike/");

  // Agent MCP connector (lib/agent/infrastructure/auth.ts): per-agent token in the URL.
  const isAgentMcp = req.nextUrl.pathname.startsWith("/api/agent/mcp/") || req.nextUrl.pathname.startsWith("/api/agent/v1/");

  // Family position for the kid tablet's mock GPS (lib/position.ts): own token, checked by the route.
  const isPosition = req.nextUrl.pathname === "/api/position";

  // Play console (domains/play, public/play): static pages and games plus the lobby/handshake API;
  // trusted devices on the family Wi-Fi, no token (it must also run in the Ponas and Reelbox apps).
  const isPlay = req.nextUrl.pathname === "/play" || req.nextUrl.pathname.startsWith("/play/") || req.nextUrl.pathname.startsWith("/api/play/");

  if (isPlay || isAuthApi || isAdminApi || isMagicLogin || isHealth || isDockApi || isCamper || isPosition ||isCarPage || isGrocery || isReading || isPonas || isDictaphone || isKino || isHike || isAgentMcp || isLoginPage) return NextResponse.next();

  if (!isLoggedIn) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    // Keep where they were going — the Android button's ?lat=&lng= link
    // must survive the login screen. API calls just get the redirect.
    if (!req.nextUrl.pathname.startsWith("/api/")) {
      loginUrl.searchParams.set("next", `${req.nextUrl.pathname}${req.nextUrl.search}`);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export const config = {
  // Home Screen app files (and each app's icons in /app-icons/) must load without a session (Safari fetches the manifest/icons on its own).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|icon-\\d+\\.png|apple-touch-icon\\.png|app-icons/|maplibre-gl-worker\\.mjs).*)"],
};
