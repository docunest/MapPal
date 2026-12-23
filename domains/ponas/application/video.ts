import { BadRequest } from "../infrastructure/http";
import { inTransaction, loadLibrary, markNoEmbed, saveLimits, type Tx } from "../infrastructure/videoRepo";
import { readPlaylist, readVideo, type Source, type YtPlaylist, type YtVideo } from "../infrastructure/youtube";
import { coverUrl, isVideoId, opsSchema, seriesForChannel, themeFor, uniqueSlug, youtubeLinks, type Limits, type Op } from "../domain/video";

const DEFAULTS: Limits = { sessionMin: 25, dayMin: 60, breakMin: 30 };

/** What the tablet's video page shows. Empty series and themes are left out. */
export async function videosForDevice() {
  const { themes, config } = await loadLibrary(false);
  return {
    limits: config ? { sessionMin: config.sessionMin, dayMin: config.dayMin, breakMin: config.breakMin } : DEFAULTS,
    themes: themes.map((t) => ({
      id: t.id, title: t.title, emoji: t.emoji, color: t.color,
      series: t.series.filter((s) => s.videos.length).map((s) => ({
        id: s.id, title: s.title, cover: s.cover ?? s.videos[0].thumb,
        videos: s.videos.map((v) => ({ id: v.id, title: v.title, thumb: v.thumb, sec: v.seconds, added: v.createdAt.getTime(), ...(v.embeddable ? {} : { full: true }) })),
      })),
    })).filter((t) => t.series.length),
  };
}

export async function reportNoEmbed(raw: unknown) {
  const id = (raw as { noEmbed?: unknown } | null)?.noEmbed;
  if (!isVideoId(id)) throw new BadRequest("noEmbed must be a video id");
  return { updated: await markNoEmbed(id) };
}

// ---------------------------------------------------------------- adding
export type AddOptions = { theme?: string; series?: string; by?: string };
export type Added = { series: string; seriesTitle: string; theme: string; added: number; known: number; skipped: number; fullPage: number; source: Source; titles: string[] };

const NOT_YOUTUBE = "No YouTube video or playlist link found. Share a video, or a playlist's own page.";

/** Links from the phone's share sheet or the agent → videos in the library, grouped. */
export async function addVideos(text: string, opt: AddOptions = {}): Promise<Added[]> {
  const links = youtubeLinks(text);
  if (!links.length) throw new BadRequest(NOT_YOUTUBE);
  if (links.length > 50) throw new BadRequest("At most 50 links at once");
  // Read everything first, so no database transaction waits for YouTube.
  const lists: Array<{ list: YtPlaylist; source: Source }> = [], singles: Array<{ video: YtVideo; source: Source }> = [], missing: string[] = [];
  for (let i = 0; i < links.length; i += 5) {
    await Promise.all(links.slice(i, i + 5).map(async (l) => {
      if (l.kind === "playlist") {
        const { value, source } = await readPlaylist(l.id);
        if (value?.videos.length) lists.push({ list: value, source }); else missing.push(l.id);
      } else {
        const { value, source } = await readVideo(l.id);
        if (value) singles.push({ video: value, source }); else missing.push(l.id);
      }
    }));
  }
  if (!lists.length && !singles.length) throw new BadRequest(`YouTube has no public video for ${missing.join(", ")} (private, deleted, or 18+)`);
  // keep the order the links came in
  const at = new Map(links.map((l, i) => [l.id, i]));
  singles.sort((a, b) => at.get(a.video.id)! - at.get(b.video.id)!);

  return inTransaction(async (tx) => {
    const out: Added[] = [];
    for (const { list, source } of lists) out.push(await addTo(tx, { title: list.title, playlistId: list.id, cover: list.cover }, list.videos, source, opt, list.skipped));
    for (const { video, source } of singles) {
      const r = await addTo(tx, { title: video.channel || "Kiti" }, [video], source, opt, 0);
      const same = out.find((o) => o.series === r.series);
      if (same) { same.added += r.added; same.known += r.known; same.fullPage += r.fullPage; same.titles.push(...r.titles); } else out.push(r);
    }
    if (missing.length) out[0].skipped += missing.length;
    return out;
  });
}

async function addTo(tx: Tx, want: { title: string; playlistId?: string; cover?: string | null }, videos: YtVideo[], source: Source, opt: AddOptions, skipped: number): Promise<Added> {
  const [themes, allSeries, known] = await Promise.all([
    tx.ponasVideoTheme.findMany({ orderBy: { position: "asc" } }),
    tx.ponasVideoSeries.findMany(),
    tx.ponasVideo.findMany({ select: { id: true, channelId: true, seriesId: true, position: true, hidden: true, title: true } }),
  ]);
  const byId = new Map(known.map((v) => [v.id, v]));
  if (opt.theme && !themes.some((t) => t.id === opt.theme)) throw new BadRequest(`No theme "${opt.theme}". Themes: ${themes.map((t) => t.id).join(", ")}`);

  let series = opt.series ? allSeries.find((s) => s.id === opt.series) : undefined;
  if (opt.series && !series) throw new BadRequest(`No series "${opt.series}"`);
  const single = !want.playlistId;
  if (!series && want.playlistId) series = allSeries.find((s) => s.playlistId === want.playlistId);
  if (!series && single) {
    const id = byId.get(videos[0].id)?.seriesId ?? seriesForChannel(videos[0].channelId, known);
    const near = allSeries.find((s) => s.id === id);
    // an asked-for theme wins: don't put the video into a series of another theme
    if (near && (!opt.theme || near.themeId === opt.theme)) series = near;
  }
  if (!series) {
    const count = new Map<string, number>();
    for (const v of videos) if (v.category) count.set(v.category, (count.get(v.category) ?? 0) + 1);
    const themeId = opt.theme ?? themeFor([...count].sort((a, b) => b[1] - a[1])[0]?.[0], themes.map((t) => t.id));
    if (!themeId) throw new BadRequest("Add a theme first");
    series = await tx.ponasVideoSeries.create({ data: {
      id: uniqueSlug(want.title, new Set(allSeries.map((s) => s.id))), themeId, title: want.title.slice(0, 120), playlistId: want.playlistId,
      cover: want.cover, position: Math.max(0, ...allSeries.map((s) => s.position)) + 10,
    } });
  }
  const seriesId = series.id;
  const fresh = videos.filter((v) => !byId.has(v.id)), old = videos.filter((v) => byId.has(v.id));
  let position = Math.max(0, ...known.filter((v) => v.seriesId === seriesId).map((v) => v.position));
  if (fresh.length) await tx.ponasVideo.createMany({ data: fresh.map((v) => ({
    id: v.id, seriesId, title: (v.title || want.title).slice(0, 200), channel: v.channel, channelId: v.channelId, thumb: v.thumb, seconds: v.seconds,
    embeddable: v.embeddable, position: (position += 10), sentBy: opt.by?.slice(0, 100),
  })) });
  // Sent again: a single video comes back if it was hidden. A playlist never un-hides or moves what the parent changed.
  if (single && old.length) await tx.ponasVideo.update({ where: { id: old[0].id }, data: { hidden: false, embeddable: old[0].embeddable, ...(opt.series || opt.theme ? { seriesId } : {}) } });
  return { series: seriesId, seriesTitle: series.title, theme: series.themeId, added: fresh.length, known: old.length, skipped, source,
    fullPage: videos.filter((v) => !v.embeddable).length, titles: fresh.slice(0, 5).map((v) => v.title) };
}

/** One short line for the phone's notification. */
export function addedText(list: Added[]): string {
  return list.map((a) => {
    const n = a.added ? `${a.added} new` : "nothing new";
    return `${a.seriesTitle}: ${n}${a.known ? `, ${a.known} already there` : ""}${a.skipped ? `, ${a.skipped} skipped (private or 18+)` : ""} → ${a.theme}`;
  }).join("\n");
}

// ---------------------------------------------------------------- arranging
export async function organizeVideos(raw: unknown): Promise<string[]> {
  const p = opsSchema.safeParse(raw);
  if (!p.success) throw new BadRequest(p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return inTransaction(async (tx) => {
    const done: string[] = [];
    for (const op of p.data) done.push(await apply(tx, op));
    return done;
  });
}

async function apply(tx: Tx, op: Op): Promise<string> {
  const needSeries = async (id: string) => (await tx.ponasVideoSeries.findUnique({ where: { id } })) ?? fail(`No series "${id}"`);
  const needTheme = async (id: string) => (await tx.ponasVideoTheme.findUnique({ where: { id } })) ?? fail(`No theme "${id}"`);
  const needVideos = async (ids: string[]) => {
    const have = new Set((await tx.ponasVideo.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((v) => v.id));
    const no = ids.filter((i) => !have.has(i));
    if (no.length) fail(`Not in the library: ${no.join(", ")}`);
  };
  switch (op.op) {
    case "theme": {
      const old = await tx.ponasVideoTheme.findUnique({ where: { id: op.id } });
      const data = { title: op.title, emoji: op.emoji, color: op.color, position: op.position };
      if (old) await tx.ponasVideoTheme.update({ where: { id: op.id }, data });
      else {
        const last = await tx.ponasVideoTheme.aggregate({ _max: { position: true } });
        await tx.ponasVideoTheme.create({ data: { ...data, id: op.id, title: op.title ?? fail("A new theme needs a title"), position: op.position ?? (last._max.position ?? 0) + 10 } });
      }
      return `theme ${op.id} ${old ? "changed" : "added"}`;
    }
    case "delete_theme": {
      await needTheme(op.id);
      if (op.move_to === op.id) fail("move_to must be another theme");
      if (op.move_to) { await needTheme(op.move_to); await tx.ponasVideoSeries.updateMany({ where: { themeId: op.id }, data: { themeId: op.move_to } }); }
      if (await tx.ponasVideoSeries.count({ where: { themeId: op.id } })) fail(`Theme "${op.id}" still has series: give move_to`);
      await tx.ponasVideoTheme.delete({ where: { id: op.id } });
      return `theme ${op.id} deleted`;
    }
    case "series": {
      if (op.theme) await needTheme(op.theme);
      const old = await tx.ponasVideoSeries.findUnique({ where: { id: op.id } });
      const data = { title: op.title, themeId: op.theme, position: op.position, cover: op.cover ?? (op.cover_video ? coverUrl(op.cover_video) : undefined) };
      if (old) await tx.ponasVideoSeries.update({ where: { id: op.id }, data });
      else {
        const last = await tx.ponasVideoSeries.aggregate({ _max: { position: true } });
        await tx.ponasVideoSeries.create({ data: { ...data, id: op.id, title: op.title ?? fail("A new series needs a title"), themeId: op.theme ?? fail("A new series needs a theme"), position: op.position ?? (last._max.position ?? 0) + 10 } });
      }
      return `series ${op.id} ${old ? "changed" : "added"}`;
    }
    case "delete_series": {
      await needSeries(op.id);
      if (op.move_to === op.id) fail("move_to must be another series");
      if (op.move_to) { await needSeries(op.move_to); await append(tx, op.move_to, (await tx.ponasVideo.findMany({ where: { seriesId: op.id }, orderBy: { position: "asc" } })).map((v) => v.id)); }
      if (await tx.ponasVideo.count({ where: { seriesId: op.id } })) fail(`Series "${op.id}" still has videos (hidden ones count): give move_to, or hide the videos instead`);
      await tx.ponasVideoSeries.delete({ where: { id: op.id } });
      return `series ${op.id} deleted`;
    }
    case "move":
      await needSeries(op.series); await needVideos(op.videos);
      await append(tx, op.series, op.videos);
      return `${op.videos.length} videos → ${op.series}`;
    case "order": {
      await needSeries(op.series);
      const all = (await tx.ponasVideo.findMany({ where: { seriesId: op.series }, orderBy: { position: "asc" } })).map((v) => v.id);
      const no = op.videos.filter((v) => !all.includes(v));
      if (no.length) fail(`Not in series "${op.series}": ${no.join(", ")}`);
      const next = [...new Set(op.videos), ...all.filter((v) => !op.videos.includes(v))];
      for (const [i, id] of next.entries()) await tx.ponasVideo.update({ where: { id }, data: { position: (i + 1) * 10 } });
      return `${op.series} reordered`;
    }
    case "video":
      await needVideos([op.id]);
      await tx.ponasVideo.update({ where: { id: op.id }, data: { title: op.title, embeddable: op.embeddable } });
      return `video ${op.id} changed`;
    case "hide": case "show":
      await needVideos(op.videos);
      await tx.ponasVideo.updateMany({ where: { id: { in: op.videos } }, data: { hidden: op.op === "hide" } });
      return `${op.videos.length} videos ${op.op === "hide" ? "hidden" : "shown"}`;
    case "limits":
      await saveLimits(tx, { sessionMin: op.session_min, dayMin: op.day_min, breakMin: op.break_min });
      return "limits saved";
  }
}

async function append(tx: Tx, seriesId: string, ids: string[]) {
  let position = (await tx.ponasVideo.aggregate({ where: { seriesId }, _max: { position: true } }))._max.position ?? 0;
  for (const id of ids) await tx.ponasVideo.update({ where: { id }, data: { seriesId, position: (position += 10) } });
}

function fail(msg: string): never { throw new BadRequest(msg); }

/** The whole library as text for the agent, hidden videos marked. */
export async function videoLibraryText(): Promise<string> {
  const { themes, config } = await loadLibrary(true);
  const c = config ?? DEFAULTS;
  const lines = [`Limits: ${c.sessionMin} min a session, ${c.dayMin} min a day, ${c.breakMin} min break between sessions.`];
  for (const t of themes) {
    lines.push("", `# ${t.emoji} ${t.title} [theme ${t.id}, position ${t.position}]`);
    for (const s of t.series) {
      lines.push(`## ${s.title} [series ${s.id}, position ${s.position}${s.playlistId ? `, playlist ${s.playlistId}` : ""}]`);
      for (const v of s.videos) lines.push(`- ${v.id} | ${v.title} | ${v.channel ?? "?"} | ${v.seconds ? `${Math.round(v.seconds / 60)} min` : "? min"}${v.embeddable ? "" : " | opens as YouTube page"}${v.hidden ? " | HIDDEN" : ""}`);
    }
  }
  return lines.join("\n");
}
