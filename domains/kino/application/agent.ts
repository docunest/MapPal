// For assistants (MapPal connector): search the index, make bookmark lists, refresh, load a dump.
import { cleanTags, hasTag, parseTitleId, searchKey } from "../domain/logic";
import type { Kind, Title } from "../domain/types";
import { BadRequest } from "../infrastructure/http";
import { createLink } from "../infrastructure/links";
import { needProvider, type IndexRow } from "../infrastructure/provider";
import * as repo from "../infrastructure/repo";
import { byOriginalName, searchTitles } from "./library";
import { refreshIndex } from "./refresh";

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

const line = (t: Title, plot: number) => `${t.id} | ${t.name}${t.originalName && t.originalName !== t.name ? ` / ${t.originalName}` : ""} (${t.year ?? "?"}) | ${t.kind} | ${t.rating ?? "-"} | ${t.genres}${plot ? ` | ${t.plot.replace(/\s+/g, " ").slice(0, plot)}` : ""}`;

export async function agentSearch(a: Record<string, unknown>) {
  const p = new URLSearchParams();
  for (const [from, to] of [["query", "q"], ["kind", "kind"], ["genre", "genre"], ["year_from", "from"], ["year_to", "to"], ["min_rating", "rating"], ["sort", "sort"], ["offset", "offset"], ["limit", "limit"]]) if (a[from] != null) p.set(to, String(a[from]));
  if (Array.isArray(a.plot_words)) for (const w of a.plot_words) p.append("word", String(w));
  const r = await searchTitles(p);
  return `${r.total} found, ${r.titles.length} shown\n${r.titles.map((t) => line(t, a.full ? 2000 : 220)).join("\n")}`;
}

/** Many names at once (any language): what filmai.in has for each. */
export async function agentFind(a: Record<string, unknown>) {
  const names = (Array.isArray(a.names) ? a.names : []).filter((x): x is string => typeof x === "string" && x.trim().length > 1).slice(0, 40);
  if (!names.length) throw new BadRequest("names is empty");
  await needProvider();
  const out: string[] = new Array(names.length);
  let at = 0;
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (at < names.length) {
        const i = at++;
        const m = /^(.*?)\s*\(?((?:19|20)\d{2})\)?\s*$/.exec(names[i]);
        const year = m?.[1] ? Number(m[2]) : null;
        const name = m?.[1] || names[i].trim();
        try {
          const hits = await byOriginalName(name.slice(0, 100));
          const near = year ? hits.filter((t) => t.year !== null && Math.abs(t.year - year) <= 1) : hits;
          out[i] = `${names[i]}:\n${near.length ? near.slice(0, 6).map((t) => `  ${line(t, 100)}`).join("\n") : hits.length ? `  no title from ${year}; other years: ${hits.slice(0, 4).map((t) => line(t, 0)).join("; ")}` : "  not found"}`;
        } catch (err) {
          out[i] = `${names[i]}:\n  search failed: ${err instanceof Error ? err.message : "error"}`;
        }
      }
    }),
  );
  return out.join("\n");
}

/** Many titles at once. Tags are added to the ones already there unless mode says otherwise. */
export async function agentBookmark(a: Record<string, unknown>, by: string) {
  const items = (Array.isArray(a.items) ? a.items.slice(0, 300) : []).map((x) => (typeof x === "string" ? { id: x } : obj(x)) as Record<string, unknown>);
  if (!items.length) throw new BadRequest("items is empty");
  const mode = ["add", "set_tags", "remove_tags", "delete"].includes(String(a.mode)) ? String(a.mode) : "add";
  const shared = cleanTags(a.tags);
  if (mode === "remove_tags" && !shared.length && !items.some((x) => cleanTags(x.tags).length)) throw new BadRequest("Say which tags to remove.");
  const known = new Set((await repo.getTitles(items.map((x) => String(x.id)).filter((id) => parseTitleId(id)))).map((t) => t.id));
  const old = new Map((await repo.listBookmarks()).map((m) => [m.titleId, m]));
  const at = new Date();
  let n = 0;
  for (const x of items) {
    const titleId = String(x.id);
    const was = old.get(titleId);
    if (!known.has(titleId) || (mode !== "add" && !was)) continue;
    const given = [...shared, ...cleanTags(x.tags)];
    const tags = mode === "delete" ? undefined : mode === "remove_tags" ? (was?.tags ?? []).filter((t) => !hasTag(given, t)) : cleanTags([...(mode === "add" ? (was?.tags ?? []) : []), ...given]);
    // A bookmark that was removed earlier starts clean instead of getting its old note back.
    const note = typeof x.note === "string" ? x.note.trim().slice(0, 500) : was ? undefined : "";
    await repo.putBookmark({ titleId, tags, note, addedBy: by, removed: mode === "delete", at });
    n++;
  }
  const bad = items.map((x) => String(x.id)).filter((id) => !known.has(id));
  const did = { add: "Bookmarked", set_tags: "Retagged", remove_tags: "Untagged", delete: "Removed" }[mode];
  return `${did} ${n}${shared.length && mode !== "delete" ? ` (${shared.join(", ")})` : ""}.${mode !== "add" && n < items.length - bad.length ? ` ${items.length - bad.length - n} were not bookmarked.` : ""}${bad.length ? ` Not in the index: ${bad.join(", ")}` : ""}`;
}

export async function agentLibrary(a: Record<string, unknown> = {}) {
  const [all, watch] = await Promise.all([repo.listBookmarks(), repo.listWatch()]);
  const tag = typeof a.tag === "string" && a.tag.trim() ? a.tag : null;
  const marks = tag ? all.filter((m) => hasTag(m.tags, tag)) : all;
  const seen = tag ? [] : watch.slice(0, 500);
  const name = new Map((await repo.getTitles([...new Set([...marks.map((m) => m.titleId), ...seen.map((w) => w.titleId)])])).map((t) => [t.id, `${t.name}${t.originalName && t.originalName !== t.name ? ` / ${t.originalName}` : ""} (${t.year ?? "?"})`]));
  const done = new Set(watch.filter((w) => w.done).map((w) => w.titleId));
  const counts = new Map<string, number>();
  for (const t of all.flatMap((m) => m.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [
    `Tags: ${[...counts].map(([t, n]) => `${t} (${n})`).join(", ") || "none"}`,
    `Bookmarks${tag ? ` tagged ${tag}` : ""} (${marks.length}): id | name | tags | note`,
    ...marks.map((m) => `${m.titleId} | ${name.get(m.titleId) ?? "?"}${done.has(m.titleId) ? " [watched]" : ""} | ${m.tags.join(", ") || "-"} | ${m.note || "-"}`),
    ...(tag ? [] : [`Watch history (${watch.length}, newest first)`, ...seen.map((w) => `${w.key} | ${name.get(w.titleId) ?? "?"} | ${w.done ? "finished" : `${Math.round(w.pos / 60)} of ${Math.round(w.dur / 60)} min`}`)]),
  ].join("\n");
}

/** Runs refresh steps for up to `ms`; answers with `next` to continue. */
export async function agentRefresh(a: Record<string, unknown>, ms = 80_000) {
  const t0 = Date.now();
  let next: Record<string, unknown> | null = obj(a.next);
  let saved = 0;
  const notes: string[] = [];
  do {
    const r = await refreshIndex(next ?? {});
    saved += r.saved;
    if (r.gone) notes.push(`${r.gone} no longer offered`);
    if (r.note) notes.push(r.note);
    next = r.next as Record<string, unknown> | null;
  } while (next && Date.now() - t0 < ms);
  return { text: `${saved} titles updated. ${next ? "Not finished: call again with next." : "Index refresh finished."}${notes.length ? ` ${notes.join(" ")}` : ""}`, next };
}

/** Loads rows from a dump file (scripts use the REST twin), so the index works before filmai.in is connected. */
export async function agentImport(a: Record<string, unknown>) {
  const rows = (Array.isArray(a.rows) ? a.rows : []).slice(0, 1000).flatMap((raw): IndexRow[] => {
    const x = obj(raw);
    const ref = parseTitleId(String(x.id));
    if (!ref || !x.name) return [];
    const num = (v: unknown) => (Number(v) > 0 ? Number(v) : null);
    const name = String(x.name);
    return [{ id: String(x.id), kind: ref.kind as Kind, name, originalName: null, search: searchKey(name), year: num(x.year), rating: num(x.rating), genres: Array.isArray(x.genres) ? x.genres.join(", ") : String(x.genres ?? ""), plot: String(x.plot ?? ""), poster: String(x.poster ?? ""), added: num(x.added), position: num(x.position) ?? 0 }];
  });
  await repo.saveIndex(rows);
  return `${rows.length} titles saved.`;
}

export async function kinoLink(name: string, origin: string) {
  const l = await createLink(name);
  return { url: `${origin}/kino?t=${l.token}`, name: l.name };
}
