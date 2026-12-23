import { KINDS, SYSTEM, aiContext, kmBetween, planSchema, tidy, unchecked, type Ask, type Found, type Kind, type LatLng, type Plan } from "../domain/plan";

/** What the search needs from outside (infrastructure/live.ts; fakes in the tests). */
export interface Ports {
  think(system: string, user: string): Promise<unknown>;
  /** Free text: a town, beach, address, or a brand inside a radius. */
  byName(q: string, near: LatLng, radiusKm?: number): Promise<Found[]>;
  byKind(kind: Kind, near: LatLng, radiusKm: number): Promise<Found[]>;
  /** Along the drive; null when there's no route. */
  onRoute(kinds: Kind[], from: LatLng, to: LatLng): Promise<Found[] | null>;
}

export type Answer = { heard: string; say: string; results: Found[]; around?: string; maybe: string[]; unchecked: string[] };

const LABEL = (k: string) => k.replace(/_/g, " ");

export async function voiceSearch(ask: Ask, p: Ports): Promise<Answer> {
  const plan: Plan = planSchema.parse(await p.think(SYSTEM, JSON.stringify(aiContext(ask))));
  const base = { heard: plan.heard ?? ask.text, maybe: plan.maybe, unchecked: unchecked(plan.needs) };
  const none = (say: string): Answer => ({ ...base, say, results: [] });

  if (plan.kind === "unclear") return none("I didn't get that. Try again?");

  if (plan.kind === "place") {
    if (!plan.name) return none("I didn't get the name. Try again?");
    for (const name of [plan.name, plan.name.split(",")[0], ...plan.maybe]) {
      const r = tidy(await p.byName(name, ask.at), 5);
      if (r.length) return { ...base, say: r.length === 1 ? r[0].name : `${r.length} places called ${name.split(",")[0]}`, results: r };
    }
    return none(`I can't find ${plan.name}.`);
  }

  if (!plan.brand && !plan.types.length) return none("I can't search for that yet.");

  let center: LatLng = ask.at, around = "you";
  if (plan.where === "destination") {
    if (!ask.destination) return none("There's no destination set in Waze.");
    center = ask.destination; around = ask.destination.name;
  } else if (plan.where === "town") {
    const t = plan.town ? (await p.byName(plan.town, ask.at))[0] : undefined;
    if (!t) return none(`I can't find ${plan.town ?? "that town"}.`);
    center = t; around = t.name;
  }

  if (plan.where === "route" && !plan.brand && ask.destination) {
    const kinds = plan.types.filter((k) => KINDS[k].layer);
    if (kinds.length === plan.types.length) {
      const r = await p.onRoute(kinds, ask.at, ask.destination);
      if (r?.length) return { ...base, around: "route", say: `${LABEL(kinds[0])} on your way`, results: tidy(r) };
    }
  }

  // Nothing close in the countryside: look wider before giving up.
  const what = plan.brand ?? plan.types.map(LABEL).join(", ");
  const first = plan.radiusKm ?? 15;
  for (const radius of plan.radiusKm ? [first] : [first, 50]) {
    const lists = plan.brand ? [await p.byName(plan.brand, center, radius)] : await Promise.all(plan.types.map((k) => p.byKind(k, center, radius)));
    const r = tidy(lists.flat().map((f) => ({ ...f, km: kmBetween(center, f) })).filter((f) => f.km <= radius));
    if (r.length) return { ...base, around, say: `${what} near ${around}`, results: r };
  }
  return none(`No ${what} found within ${plan.radiusKm ?? 50} km of ${around}.`);
}
