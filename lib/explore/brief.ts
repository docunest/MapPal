// The task text for an assistant (explore_brief): where the family is, what is wanted, what's known already.
// Two modes (owner, 2026-12-22): "now" = everything within 20 km and along the way, quickly; "area" = 100 km, thorough.
import { distanceMeters } from "../geo";
import { CATEGORIES, CATEGORY_IDS, type CarState, type Category } from "./places";
import { BAZAAR, SWEETS, wordsFor } from "./words";

export type Mode = "now" | "area";
export const RADIUS_KM: Record<Mode, number> = { now: 20, area: 100 };
export const HOURS_FRESH_DAYS = 30;

export interface KnownPlace { id: string; name: string; category: string; kind: string; lat: number; lng: number; hours: string | null; hoursAt: Date | null; gone: boolean }
export interface BriefInput {
  mode: Mode;
  categories: Category[];
  center: { lat: number; lng: number; label: string; why: string };
  state: CarState | null;
  stateAgeMin: number | null;
  country: string;
  known: KnownPlace[];
  now: Date;
  /** Public holidays in the next days, "2026-12-25". */
  holidays: string[];
}

const at = (p: { lat: number; lng: number }) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;

/** The next [km] of the route, a point about every [every] km. */
export function ahead(route: [number, number][], maxKm: number, every: number): { lat: number; lng: number; km: number }[] {
  const out: { lat: number; lng: number; km: number }[] = [];
  let sum = 0;
  let last = -Infinity;
  for (let i = 0; i < route.length; i++) {
    if (i) sum += distanceMeters({ lat: route[i - 1][0], lng: route[i - 1][1] }, { lat: route[i][0], lng: route[i][1] }) / 1000;
    if (sum > maxKm) break;
    if (sum - last >= every) { out.push({ lat: route[i][0], lng: route[i][1], km: sum }); last = sum; }
  }
  return out;
}

const WANT: Record<Category, (cc: string) => string> = {
  pit: () => "Fuel (diesel), public toilets, parking a camper van fits in (say so when there's a height limit), rest areas, water, dump stations. On a motorway name the direction it can be entered from (access_note).",
  explore: () => "Cool places worth a stop: viewpoints, nature, beaches, odd or industrial sights, castles, pretty villages, things a 6-year-old and a teenager enjoy, events on these dates. Hidden gems over top-10 lists; open to visitors; reachable with a camper van.",
  snack: (cc) => `Mainly patisseries, desserts, ice cream, churros; then fast-food chains. NO restaurants, tapas bars or plain cafés. Search words here: ${wordsFor(SWEETS, cc).join(", ")}.`,
  shopping: (cc) => `Supermarkets (Lidl, Mercadona, Aldi, Carrefour and the like), Chinese bazaars / one-euro shops, major malls. Small local shops (small_shop) only where nothing else is within reach. Words for bazaars here: ${wordsFor(BAZAAR, cc).join(", ")}.`,
};

export function briefText(b: BriefInput): string {
  const tz = b.state?.tz ?? "Europe/Madrid";
  const local = b.now.toLocaleString("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const r = RADIUS_KM[b.mode];
  const s = b.state;
  const L: string[] = [];
  L.push(`# Explore index: ${b.mode === "now" ? "NOW (quick)" : "AREA (thorough)"}`, "");
  L.push(`Local time: ${local} (${tz}). Country: ${b.country.toUpperCase()}.`);
  L.push(`Centre: ${b.center.label} ${at(b.center)} (${b.center.why}).`);
  if (s) {
    L.push(`Car: ${at({ lat: s.pos[0], lng: s.pos[1] })}, ${b.stateAgeMin} min ago${s.speed ? `, ${Math.round(s.speed)} km/h` : ""}.`);
    if (s.dest) L.push(`Destination: ${s.dest.title} ${at(s.dest)}${s.eta ? `, arrival about ${new Date(s.eta).toLocaleString("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ""}.`);
    const way = ahead(s.route, b.mode === "now" ? 60 : 200, b.mode === "now" ? 8 : 25);
    if (way.length > 1) L.push(`The way ahead: ${way.map((p) => `${Math.round(p.km)} km ${at(p)}`).join(" · ")}`);
  }
  L.push("", "## Where");
  L.push(
    b.mode === "now"
      ? `Everything within ${r} km of the centre${s?.route.length ? ", and within 3 km of the way ahead: places ahead beat places behind" : ""}. The family needs this in the next hour or two: things open now or soon come first. Aim for 25-40 places in about 10 minutes of work.`
      : `Within ${r} km of the centre${s?.dest ? " and around the destination" : ""}. Take your time: 80-150 places spread over the towns and the way, best first.`,
  );
  L.push("", "## What");
  for (const c of b.categories) L.push(`- **${c}** (${CATEGORIES[c].title}; kind: ${CATEGORIES[c].kinds.join(" | ")}): ${WANT[c](b.country)}`);
  L.push("", "## Opening hours: the most important field");
  L.push(
    "The owner must never drive to a closed shop. For every place look the hours up (the chain's store page, the shop's own page, Google Maps) and give them in OpenStreetMap syntax: `Mo-Fr 09:00-14:00,17:00-20:30; Sa 09:00-14:00; Su,PH off`.",
    "- Always settle Sunday and public holidays (PH) explicitly.",
    "- Afternoon breaks matter: small shops here often close about 14:00-17:00.",
    `- Special days go in \`exceptions\`${b.holidays.length ? `; public holidays coming up: ${b.holidays.join(", ")}` : ""}. Check 24, 25, 26, 31 December and 1, 6 January when they are within two weeks.`,
    "- Can't find them? `opening_hours: null`. Never guess: the car then says \"hours unknown\".",
    "- Give `hours_source`. If a place has closed for good, push it with `closed_for_good: true`.",
  );
  const fresh = b.now.getTime() - HOURS_FRESH_DAYS * 86_400_000;
  const near = b.known.filter((k) => !k.gone && (b.categories as string[]).includes(k.category));
  const checked = new Set(b.known.filter((k) => k.gone || (k.hours && k.hoursAt && k.hoursAt.getTime() > fresh)).map((k) => k.id));
  const wanted = (s?.missing ?? []).filter((m) => (b.categories as string[]).includes(m.category) && !checked.has(m.osm)).slice(0, b.mode === "now" ? 40 : 120);
  if (wanted.length) {
    L.push("", `## Hours wanted (${wanted.length}): on the car's map without hours, nearest first. Do these first and give back their \`osm\` id.`);
    for (const m of wanted) L.push(`- ${m.osm} | ${m.name} | ${m.category}/${m.kind} | ${at(m)}`);
  }
  const stale = near.filter((k) => !k.hours || !k.hoursAt || k.hoursAt.getTime() <= fresh);
  if (stale.length) {
    L.push("", `## Known, hours missing or older than ${HOURS_FRESH_DAYS} days (${stale.length}): check again`);
    for (const k of stale.slice(0, 60)) L.push(`- ${k.name} | ${k.category}/${k.kind} | ${at(k)}${k.hours ? ` | was: ${k.hours}` : ""}`);
  }
  const done = near.filter((k) => !stale.includes(k));
  if (done.length) L.push("", `## Known and fresh (${done.length}): skip these`, done.slice(0, 200).map((k) => k.name).join(" · "));
  L.push("", "## How to answer", "Call `explore_push` with up to 40 places at a time, as soon as you have a batch: the car shows them within minutes. Only places you verified, exact coordinates (not the town's centre), ratings with their source when you saw them. The reply names what was refused and why: fix and push those again. End with one line to the owner: how many places per category, how many with hours.");
  return L.join("\n");
}

export function centerOf(mode: Mode, s: CarState | null, given: { lat: number; lng: number; label: string } | null, guess: { lat: number; lng: number; label: string } | null): BriefInput["center"] | null {
  if (given) return { ...given, why: "as asked" };
  if (s) {
    const here = { lat: s.pos[0], lng: s.pos[1] };
    // A longer task prepares the place they're heading to; a quick one what's around them.
    if (mode === "area" && s.dest && distanceMeters(here, s.dest) > 30_000) return { lat: s.dest.lat, lng: s.dest.lng, label: s.dest.title, why: "the destination" };
    return { ...here, label: "the car", why: "its position" };
  }
  return guess ? { ...guess, why: "best guess from older hints" } : null;
}
export const categoriesFrom = (v: unknown): Category[] => {
  const l = Array.isArray(v) ? CATEGORY_IDS.filter((c) => v.includes(c)) : [];
  return l.length ? l : CATEGORY_IDS;
};
