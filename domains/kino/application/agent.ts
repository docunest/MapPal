// For assistants (MapPal connector): search the index, make bookmark lists, refresh, load a dump.
import { cleanTags, hasTag, okKidFit, okMinutes, parseTitleId, REVIEW, searchKey } from "../domain/logic";
import type { Title, Wish } from "../domain/types";
import { BadRequest } from "../infrastructure/http";
import { createLink } from "../infrastructure/links";
import * as repo from "../infrastructure/repo";
import { searchTitles, toRows } from "./library";

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

const len = (t: Title) => `${t.minutes ? `${t.minutes} min${t.kind === "series" ? "/episode" : ""}` : "length ?"}${t.langs ? ` | langs: ${t.langs.join(" ") || "none"}` : ""} | 6yo: ${t.kidFit ? `${t.kidFit}/5${t.kidNote ? ` (${t.kidNote})` : ""}` : "?"}`;
const line = (t: Title, plot: number) => `${t.id} | ${t.name}${t.originalName && t.originalName !== t.name ? ` / ${t.originalName}` : ""} (${t.year ?? "?"}) | ${t.kind} | ${len(t)} | ${t.rating ?? "-"} | ${t.genres}${plot ? ` | ${t.plot.replace(/\s+/g, " ").slice(0, plot)}` : ""}`;

export async function agentSearch(a: Record<string, unknown>) {
  const p = new URLSearchParams();
  for (const [from, to] of [["query", "q"], ["kind", "kind"], ["genre", "genre"], ["year_from", "from"], ["year_to", "to"], ["min_rating", "rating"], ["min_minutes", "minMin"], ["max_minutes", "maxMin"], ["sort", "sort"], ["offset", "offset"], ["limit", "limit"]]) if (a[from] != null) p.set(to, String(a[from]));
  if (Array.isArray(a.plot_words)) for (const w of a.plot_words) p.append("word", String(w));
  const [r, banned, dropped] = await Promise.all([searchTitles(p), repo.listBanned(), repo.listDropped().then((d) => new Set(d))]);
  const ok = r.titles.filter((t) => !banned.includes(t.id));
  const hidden = r.titles.length - ok.length;
  return `${r.total} found, ${ok.length} shown${hidden ? ` (${hidden} banned by the owner left out)` : ""}\n${ok.map((t) => `${dropped.has(t.id) ? "[DROPPED by the owner] " : ""}${line(t, a.full ? 2000 : 220)}`).join("\n")}`;
}

/** "Inception (2010)" → name and year. */
function nameYear(raw: string): { name: string; year: number | null } {
  const m = /^(.*?)\s*\(?((?:19|20)\d{2})\)?\s*$/.exec(raw.trim());
  return m?.[1] ? { name: m[1].slice(0, 100), year: Number(m[2]) } : { name: raw.trim().slice(0, 100), year: null };
}

/** Many names at once against the index: Lithuanian names, and original names Kino has met. */
export async function agentFind(a: Record<string, unknown>) {
  const names = (Array.isArray(a.names) ? a.names : []).filter((x): x is string => typeof x === "string" && x.trim().length > 1).slice(0, 40);
  if (!names.length) throw new BadRequest("names is empty");
  const out: string[] = [];
  const banned = new Set(await repo.listBanned());
  const dropped = new Set(await repo.listDropped());
  for (const raw of names) {
    const { name, year } = nameYear(raw);
    const { titles } = await repo.findTitles({ q: name, yearFrom: year ? year - 1 : undefined, yearTo: year ? year + 1 : undefined, limit: 100 });
    const exact = (t: Title) => [t.name, t.originalName ?? ""].some((n) => searchKey(n) === searchKey(name));
    titles.sort((x, y) => Number(exact(y)) - Number(exact(x)));
    out.push(`${raw}:\n${titles.length ? titles.slice(0, 6).map((t) => `  ${banned.has(t.id) ? "[BANNED by the owner] " : dropped.has(t.id) ? "[DROPPED by the owner] " : ""}${line(t, 100)}`).join("\n") : "  not under this name in the index"}`);
  }
  return out.join("\n");
}

/** Bookmarks by name: Kino on the phone looks them up on filmai.in when it opens. */
async function wish(items: Record<string, unknown>[], shared: string[], by: string): Promise<number> {
  const list = await repo.getWishes();
  for (const x of items) {
    const { name, year } = nameYear(String(x.name));
    const w: Wish = { name, year: Number(x.year) || year, tags: cleanTags([...shared, ...cleanTags(x.tags)]), note: typeof x.note === "string" ? x.note.trim().slice(0, 500) : "", by, missing: false };
    const i = list.findIndex((o) => o.name.toLowerCase() === w.name.toLowerCase() && o.year === w.year);
    if (i >= 0) list[i] = { ...w, tags: cleanTags([...list[i].tags, ...w.tags]) };
    else list.push(w);
  }
  await repo.setWishes(list);
  return items.length;
}

/** Many titles at once. Tags are added to the ones already there unless mode says otherwise. */
export async function agentBookmark(a: Record<string, unknown>, by: string) {
  const all = (Array.isArray(a.items) ? a.items.slice(0, 300) : []).map((x) => (typeof x === "string" ? { id: x } : obj(x)) as Record<string, unknown>);
  const named = all.filter((x) => !x.id && typeof x.name === "string" && x.name.trim().length > 1);
  const items = all.filter((x) => !named.includes(x));
  if (!all.length) throw new BadRequest("items is empty");
  const mode = ["add", "set_tags", "remove_tags", "delete"].includes(String(a.mode)) ? String(a.mode) : "add";
  const shared = cleanTags(a.tags);
  if (mode === "remove_tags" && !shared.length && !items.some((x) => cleanTags(x.tags).length)) throw new BadRequest("Say which tags to remove.");
  if (named.length && mode !== "add") throw new BadRequest("Only mode add works with names; use ids.");
  const wished = named.length ? await wish(named, shared, by) : 0;
  const known = new Set((await repo.getTitles(items.map((x) => String(x.id)).filter((id) => parseTitleId(id)))).map((t) => t.id));
  const old = new Map((await repo.listBookmarks()).map((m) => [m.titleId, m]));
  const banned = new Set(await repo.listBanned());
  const dropped = new Set(await repo.listDropped());
  const at = new Date();
  const writes: repo.BookmarkWrite[] = [];
  const skipped: string[] = [];
  const declined: string[] = [];
  for (const x of items) {
    const titleId = String(x.id);
    const was = old.get(titleId);
    if (!known.has(titleId) || (mode !== "add" && !was)) continue;
    if (banned.has(titleId)) {
      skipped.push(titleId);
      continue;
    }
    const given = [...shared, ...cleanTags(x.tags)];
    // Swiped away in Review: don't put it back in front of the owner as a suggestion. A plain bookmark (they asked for it) is fine.
    if (mode === "add" && dropped.has(titleId) && hasTag(given, REVIEW)) {
      declined.push(titleId);
      continue;
    }
    const tags = mode === "delete" ? undefined : mode === "remove_tags" ? (was?.tags ?? []).filter((t) => !hasTag(given, t)) : cleanTags([...(mode === "add" ? (was?.tags ?? []) : []), ...given]);
    // A bookmark that was removed earlier starts clean instead of getting its old note back.
    const note = typeof x.note === "string" ? x.note.trim().slice(0, 500) : was ? undefined : "";
    writes.push({ titleId, tags, note, addedBy: by, removed: mode === "delete", at });
  }
  await repo.putBookmarks(writes);
  // Lengths can ride along with any mode (same as filmai_set_minutes).
  const lengths = items.map((x) => ({ id: String(x.id), minutes: okMinutes(Number(x.minutes)) })).filter((r): r is { id: string; minutes: number } => known.has(r.id) && r.minutes !== null);
  const timed = lengths.length ? await repo.setMinutes(lengths) : 0;
  // "Good for the 6-year-old" too.
  const fits = items.map((x) => ({ id: String(x.id), fit: okKidFit(Number(x.kid_fit)), note: typeof x.kid_note === "string" ? x.kid_note.trim().slice(0, 300) : "" })).filter((r): r is { id: string; fit: number; note: string } => known.has(r.id) && r.fit !== null);
  const judged = fits.length ? await repo.setKidFit(fits) : 0;
  const n = writes.length;
  const bad = items.map((x) => String(x.id)).filter((id) => !known.has(id));
  const did = { add: "Bookmarked", set_tags: "Retagged", remove_tags: "Untagged", delete: "Removed" }[mode];
  return `${did} ${n}${timed ? `, ${timed} lengths saved` : ""}${judged ? `, ${judged} kid scores saved` : ""}${shared.length && mode !== "delete" ? ` (${shared.join(", ")})` : ""}.${mode !== "add" && n < items.length - bad.length - skipped.length ? ` ${items.length - bad.length - skipped.length - n} were not bookmarked.` : ""}${skipped.length ? ` Banned by the owner, left alone: ${skipped.join(", ")}.` : ""}${declined.length ? ` Dropped by the owner in Review earlier, not suggested again: ${declined.join(", ")}.` : ""}${bad.length ? ` Not in the index: ${bad.join(", ")}` : ""}${wished ? ` ${wished} left by name: Kino looks them up on filmai.in the next time the owner opens it; filmai_library then shows which were not found.` : ""}`;
}

/** Lengths from the assistant's own knowledge (film, or one typical episode). filmai.in's runtime replaces them when the phone opens a title. */
export async function agentMinutes(a: Record<string, unknown>) {
  const items = (Array.isArray(a.items) ? a.items.slice(0, 500) : []).map(obj);
  const rows = items.map((x) => ({ id: String(x.id ?? ""), minutes: okMinutes(Number(x.minutes)) })).filter((r): r is { id: string; minutes: number } => Boolean(parseTitleId(r.id)) && r.minutes !== null);
  if (!rows.length) throw new BadRequest("items need id and minutes (1–600).");
  const n = await repo.setMinutes(rows);
  return `Saved ${n} lengths.${n < rows.length ? ` ${rows.length - n} ids are not in the index.` : ""}${rows.length < items.length ? ` ${items.length - rows.length} items had no usable id or minutes.` : ""}`;
}

export async function agentLibrary(a: Record<string, unknown> = {}) {
  const [all, watch, wishes, banned, dropped] = await Promise.all([repo.listBookmarks(), repo.listWatch(), repo.getWishes(), repo.listBanned(), repo.listDropped()]);
  const tag = typeof a.tag === "string" && a.tag.trim() ? a.tag : null;
  const marks = tag ? all.filter((m) => hasTag(m.tags, tag)) : all;
  const seen = tag ? [] : watch.slice(0, 500);
  const titles = await repo.getTitles([...new Set([...marks.map((m) => m.titleId), ...seen.map((w) => w.titleId), ...(tag ? [] : [...banned, ...dropped])])]);
  const name = new Map(titles.map((t) => [t.id, `${t.name}${t.originalName && t.originalName !== t.name ? ` / ${t.originalName}` : ""} (${t.year ?? "?"})`]));
  const info = new Map(titles.map((t) => [t.id, `${t.kind}, ${len(t)}`]));
  const noLength = marks.filter((m) => !titles.find((t) => t.id === m.titleId)?.minutes).length;
  const done = new Set(watch.filter((w) => w.done).map((w) => w.titleId));
  const counts = new Map<string, number>();
  for (const t of all.flatMap((m) => m.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [
    `Tags: ${[...counts].map(([t, n]) => `${t} (${n})`).join(", ") || "none"}`,
    `Bookmarks${tag ? ` tagged ${tag}` : ""} (${marks.length}${noLength ? `, ${noLength} without a length: add them with filmai_set_minutes` : ""}): id | name | kind, length | tags | note`,
    ...marks.map((m) => `${m.titleId} | ${name.get(m.titleId) ?? "?"}${done.has(m.titleId) ? " [watched]" : ""} | ${info.get(m.titleId) ?? "?"} | ${m.tags.join(", ") || "-"} | ${m.note || "-"}`),
    ...(wishes.length ? [`Asked for by name (${wishes.length})`, ...wishes.map((w) => `${w.name} (${w.year ?? "?"}) | ${w.missing ? "NOT FOUND on filmai.in" : "waiting until Kino is opened"}`)] : []),
    ...(tag || !banned.length ? [] : [`Banned, never suggest (${banned.length}): ${banned.map((id) => `${id} ${name.get(id) ?? "?"}`).join("; ")}`]),
    ...(tag || !dropped.length ? [] : [`Dropped in Review, don't suggest again unless the owner names them (${dropped.length}): ${dropped.map((id) => `${id} ${name.get(id) ?? "?"}`).join("; ")}`]),
    ...(tag ? [] : [`Watch history (${watch.length}, newest first)`, ...seen.map((w) => `${w.key} | ${name.get(w.titleId) ?? "?"} | ${w.done ? "finished" : `${Math.round(w.pos / 60)} of ${Math.round(w.dur / 60)} min`}`)]),
  ].join("\n");
}

/** filmai.in answers phones, not cloud servers, so the phone does the reading. */
export async function agentRefresh() {
  const r = await repo.getRefresh();
  await repo.setRefresh({ ...r, asked: true });
  return `Asked. Kino adds the new titles the next time the owner opens it (it also does this once a day by itself). Last done: ${r.at ? new Date(r.at).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never"}.`;
}

/** Loads rows from a dump file (scripts use the REST twin). */
export async function agentImport(a: Record<string, unknown>) {
  const rows = toRows(a.rows);
  await repo.saveIndex(rows);
  return `${rows.length} titles saved.`;
}

export async function kinoLink(name: string, origin: string) {
  const l = await createLink(name);
  return { url: `${origin}/kino?t=${l.token}`, name: l.name };
}
