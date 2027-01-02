// MapPal agent connector (MCP, and the same tools over REST at
// /api/agent/v1/<tool>). Token per agent (infrastructure/auth.ts).
// Pipeline: preview_briefs → owner's yes → get_briefs (every task at once) →
// submit_results → finish_run. Rules (charter, output format, use cases) are
// read and changed here too; every change is a stored version.
import { z } from "zod";
import { serveMcp, textResult, type McpContent, type McpResult, type McpServerDef, type McpTool } from "@/lib/mcp/server";
import { reviewsSchema } from "../domain/review";
import { nodeSchema } from "../domain/profile";
import { buildUseCaseTree } from "../domain/tree";
import { agentFromToken } from "../infrastructure/auth";
import { listUsers, mintAgentToken, mintLoginLink } from "../infrastructure/access";
// The grocery list's published surface only (hard rules §3): its family links.
import { createFamilyLink } from "@/domains/grocery";
import { addedText, addVideos, currentPlan, learningReport, organizeVideos, setPlan, videoLibraryText } from "@/domains/ponas";
import { readingReport } from "@/domains/reading";
import { agentBookmark, agentFind, agentImport, agentLibrary, agentMinutes, agentRefresh, agentSearch, agentSizes, kinoLink } from "@/domains/kino";
import { hikeFinds, hikeLink, remoteActions, remoteHelp, runRemote } from "@/domains/hike";
import { appStatusText, camperAppStatus, requestCamperUpdate } from "@/lib/camper/app";
import { camperLogs, logsText } from "@/lib/camper/logs";
import { exploreBrief, explorePush, pushSchema, pushText } from "@/lib/explore";
import { newCorrelationId } from "../infrastructure/events";
import { indexArea } from "../infrastructure/osmIndex";
import { loadPayload } from "../infrastructure/repo";
import { currentRule, listRules, restoreRule, ruleHistory, RuleError, saveRule } from "../infrastructure/rules";
import { previewBriefs, pullBriefs, submitResults, type BriefArgs } from "./briefs";
import { discoverPrompt, submitDiscoveries } from "./discover";
import { discoveriesSchema } from "../domain/discover";
import { finishRun, runStatus } from "./finish";
import { RunError } from "./guard";
import { fetchImageForAgent, fetchPageForAgent, type AgentReply } from "./runFlow";
import { getTravelState, setLocation, travelText } from "./travel";

const INFO = { name: "mappal-agent", title: "MapPal place agent", version: "0.6.0" };

const INSTRUCTIONS = `MapPal checks places for a family living in a camper van in Spain and Portugal. You judge; the server does the free work (place index, rules, location) and counts what you cost.
Flow: 1) ask the owner for their Claude weekly usage % (/usage); note the time. 2) get_travel_state — check the location hints; set_location if the owner says otherwise. 3) preview_briefs (free) — show it to the owner, WAIT for a yes. 4) get_briefs(owner_approved=true) — every brief at once: charter, output format, location, then per use case its rules, the known places (never return those) and the places to judge. If your call times out, the pull was still built: get_pull (no arguments) returns it. 5) submit_results per brief. 6) ask for /usage again; run the skill's usage.mjs --since <time>; finish_run with both. Tell the owner the cost line and the pull page.
"More" in the same area = just call preview_briefs/get_briefs again: places already judged are excluded automatically.
Discover mode (you name the places instead of judging a list): preview_discover (free) → owner yes → discover → search and check each place → submit_discoveries per use case → finish_run. Rules: get_rules, rule_history, update_rule (stored as a new version with your note; the owner can restore any version), restore_rule.
The server stops you at caps ("CAP HIT"): stop, submit what you have, finish_run. Your verdicts are AI output and are shown as such.
Car Explore ("index now", "index this area", "find me shops / snacks / places around"): explore_brief(mode "now" or "area") → do what it says → explore_push in batches. No pull, approval or cost log needed: the owner asking is the yes. Opening hours are the point of it.
Films (the owner's filmai.in collection): filmai_find, filmai_search, filmai_library, filmai_bookmark, filmai_set_minutes, filmai_refresh_index; no pull or cost log needed for these.
Kid tablet videos (curated YouTube in Ponas): video_library, video_add, video_organize; add only what the owner chose.
Camper wall screen (Z1) app: camper_status (version, online), camper_update (install the newest release now), camper_logs (its log).
Hike app on the same Z1 (while the kid walks with it): hike_remote (status, screenshot, tap, js, logs, restart …). What he found and photographed: hike_finds, then hike_finds(photo) to see and identify each.
Access: for the grocery list use issue_grocery_link. When the owner needs to log in, or a new app, agent or device needs access, make it yourself — issue_login_link (list_users for who) or issue_agent_token — and give the owner the clickable URL. Never tell the owner to paste tokens into Vercel or anywhere else.`;

const runId = { type: "string", description: "Pull id (run_…) from get_briefs" };
const where = {
  lat: { type: "number" },
  lng: { type: "number" },
  label: { type: "string", description: "Name for a given point" },
  use_cases: { type: "array", items: { type: "string" }, description: "Default: all use cases (get_rules lists the tree). A group (e.g. food) means all its use cases (cafes, bars, restaurants, fast-food)." },
  page_size: { type: "number", description: "Places per use case (default from its rules)" },
};

const TOOLS: McpTool[] = [
  { name: "get_travel_state", title: "Where is the family?", description: "Best guess of the family's position from every hint (car GPS log, car route requests, car bookmarks, links shared from a phone, the owner's pin, stops), each hint with its weight and whether it was used; destinations; the target briefs will use.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "set_location", title: "Pin where the family is", description: "Record the position the owner told you (outranks every other hint). Returns the new travel state.", inputSchema: { type: "object", properties: { lat: { type: "number" }, lng: { type: "number" }, label: { type: "string" } }, required: ["lat", "lng"] } },
  { name: "index_area", title: "Fill the place index", description: "Reads OpenStreetMap for missing or stale (> 30 days) cells (≈ 30 × 20 km) within radius_km, nearest first, ~45 s per call (one or two cells). Free. Call again until 0 missing. refresh=true re-reads fresh cells too.", inputSchema: { type: "object", properties: { lat: { type: "number" }, lng: { type: "number" }, radius_km: { type: "number" }, refresh: { type: "boolean" } } } },
  { name: "preview_briefs", title: "Preview (free)", description: "What a pull would contain: zone, per use case how many places are in the index, dropped by the rules, already known, on this page, left for later; layer versions and hashes. Nothing is spent. Show to the owner and wait for a yes.", inputSchema: { type: "object", properties: where } },
  { name: "get_briefs", title: "Get every brief at once", description: "After the owner's yes: the full tasks — shared layers once (charter, output format, location), then per use case: its rules, the known places (negative list), the places to judge with facts and one photo each. Counted against the caps. Same arguments as preview_briefs.", inputSchema: { type: "object", properties: { ...where, owner_approved: { type: "boolean" } }, required: ["owner_approved"] } },
  { name: "preview_discover", title: "Discover: preview the search (free)", description: "Discover mode: instead of judging a list, YOU name the best places (top `count` within `radius_km`) from what you know and can check (Google Maps, Instagram, websites). Returns the exact prompt: rules, the family's likes and blacklist, the known places to skip. Nothing is opened. Show the owner and wait for a yes.", inputSchema: { type: "object", properties: { ...where, count: { type: "number", description: "Places per use case (default 25, ≤ 30)" }, radius_km: { type: "number", description: "Default: the use case's radius, or 10 km" } } }, annotations: { readOnlyHint: true } },
  { name: "discover", title: "Discover: start (after the owner's yes)", description: "Opens a discover pull and returns the prompt (same as preview_discover) with its run_id. Then search, check every place, and answer with submit_discoveries per use case. The server cross-checks OpenStreetMap; places only on Google Maps or Instagram are kept, marked 'not on the map'.", inputSchema: { type: "object", properties: { ...where, count: { type: "number" }, radius_km: { type: "number" }, owner_approved: { type: "boolean" } }, required: ["owner_approved"] } },
  { name: "submit_discoveries", title: "Discover: submit what you found", description: "Your places for one use case of a discover pull (≤ 30 per call), in layer 2's format. Each is matched to OpenStreetMap; the reply says which matched, which aren't on the map, and which were skipped (already known).", inputSchema: { type: "object", properties: { run_id: runId, use_case: { type: "string" }, places: z.toJSONSchema(discoveriesSchema, { io: "input" }) as Record<string, unknown> }, required: ["run_id", "use_case", "places"] } },
  { name: "get_pull", title: "Read a pull again", description: "The full text get_briefs returned for run_id (photos as links). Use it when get_briefs timed out on your side: the pull was still built. Without run_id: your newest pull. Free; nothing is counted again.", inputSchema: { type: "object", properties: { run_id: runId } }, annotations: { readOnlyHint: true } },
  { name: "submit_results", title: "Submit verdicts for a brief", description: "Results for places of one brief (ids like c3, e2), in the output-format layer's shape, ≤ 20 per call. Re-submitting an id replaces it.", inputSchema: { type: "object", properties: { brief_id: { type: "string" }, results: z.toJSONSchema(reviewsSchema) as Record<string, unknown> }, required: ["brief_id", "results"] } },
  { name: "fetch_page", title: "Read a web page (counted)", description: "A page as plain text (≤ 8,000 characters) plus menu links and images. Counts as one page and its tokens.", inputSchema: { type: "object", properties: { run_id: runId, url: { type: "string" } }, required: ["run_id", "url"] } },
  { name: "fetch_image", title: "Look at one image (counted)", description: "One image by URL (e.g. a menu photo). Counts as one image and its tokens.", inputSchema: { type: "object", properties: { run_id: runId, url: { type: "string" } }, required: ["run_id", "url"] } },
  {
    name: "finish_run",
    title: "Finish the pull and log the cost",
    description: "Closes the pull and returns the measured cost log: tokens served, Claude's own tokens (from usage.mjs), the owner's /usage % before and after.",
    inputSchema: {
      type: "object",
      properties: {
        run_id: runId,
        usage_before_pct: { type: "number" },
        usage_after_pct: { type: "number" },
        claude_input_tokens: { type: "number" },
        claude_output_tokens: { type: "number" },
        claude_cache_read_tokens: { type: "number" },
        claude_cache_write_tokens: { type: "number" },
        model: { type: "string" },
        notes: { type: "string", description: "Yield report: what was worth it, what wasn't and why (a rule to change?)" },
      },
      required: ["run_id"],
    },
  },
  { name: "get_run", title: "Cost log so far", description: "A pull's counters, kept places and pass test so far.", inputSchema: { type: "object", properties: { run_id: runId }, required: ["run_id"] }, annotations: { readOnlyHint: true } },
  { name: "get_rules", title: "Read the rules", description: "Without slug: every layer (charter, output-format, usecase:<name>) with its current version and hash. Use cases are a tree (food → cafes, bars…); a child inherits what it leaves out and its drop/score rules come after its parents'. With slug: its full text and, for a use case, its own rules as JSON (select / drop / score …, parent).", inputSchema: { type: "object", properties: { slug: { type: "string" } } }, annotations: { readOnlyHint: true } },
  { name: "rule_history", title: "Rule versions", description: "Every version of one layer: number, hash, who, when, why.", inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] }, annotations: { readOnlyHint: true } },
  {
    name: "update_rule",
    title: "Change a rule (new version)",
    description: "Saves a new version of a layer — body (the text) and, for a use case, config (the JSON rules, the whole object; see get_rules for the current one and its format). A new slug usecase:<name> adds a use case; set config.parent to put it under another (it inherits area, layers, page size, text and drop/score rules). No select = a group. note (why) is required. Takes effect for the next preview; the owner can restore any version.",
    inputSchema: { type: "object", properties: { slug: { type: "string" }, body: { type: "string" }, config: z.toJSONSchema(nodeSchema, { io: "input" }) as Record<string, unknown>, title: { type: "string" }, note: { type: "string" } }, required: ["slug", "note"] },
  },
  { name: "restore_rule", title: "Restore a rule version", description: "Makes an earlier version current again (saved as a new version).", inputSchema: { type: "object", properties: { slug: { type: "string" }, version: { type: "number" } }, required: ["slug", "version"] } },
  { name: "explore_brief", title: "Car Explore: what to index", description: "The task for refreshing the car's Explore screen: where the car is, its destination and the way ahead, the four categories (pit stops, cool places, snacks, shopping) with search words in the country's languages, public holidays coming up, which places need opening hours and which are known already. mode 'now' = quick, 20 km around and along the way; 'area' = thorough, 100 km (around the destination when there is one). Free.", inputSchema: { type: "object", properties: { mode: { type: "string", enum: ["now", "area"] }, categories: { type: "array", items: { type: "string", enum: ["pit", "explore", "snack", "shopping"] }, description: "Default: all" }, lat: { type: "number", description: "Only when the owner names another place" }, lng: { type: "number" }, label: { type: "string" }, country: { type: "string", description: "Two letters, with lat/lng in another country" } }, required: ["mode"] }, annotations: { readOnlyHint: true } },
  { name: "explore_push", title: "Car Explore: save places", description: "Up to 40 checked places per call; the car shows them within minutes. Pushing a place again updates it. Opening hours are validated: the reply lists what was refused and why.", inputSchema: { type: "object", properties: { places: { type: "array", minItems: 1, maxItems: 40, items: z.toJSONSchema(pushSchema, { io: "input" }) as Record<string, unknown> } }, required: ["places"] } },
  { name: "list_users", title: "Who can log in", description: "The family's login accounts (name, email). Use before issue_login_link when unsure who.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "issue_login_link", title: "Make a login link", description: "Makes a single-use, 30-day sign-in link for a family account (by name or email; empty = the only account) and returns the clickable URL. Give the owner this URL. Never tell the owner to paste tokens anywhere.", inputSchema: { type: "object", properties: { who: { type: "string", description: "Name or email (list_users)" } } } },
  { name: "issue_grocery_link", title: "Make a grocery list link", description: "Makes a new family link to the shared grocery list (/grocery?t=…, revocable in the grocery app) and returns the clickable URL. Give the owner this URL.", inputSchema: { type: "object", properties: { name: { type: "string", description: "Whose phone, e.g. 'owner iPhone'" } } } },
  { name: "learning_report", title: "Kid tablet: learning log", description: "Ponas kid tablet (sdk/ponas.js): per learning game the answers, first-try rate, bad apples, suns earned, active minutes, how often the time cap held suns back, and a verdict (too easy / too hard / guessing / ok); per mode, level, font and item the same. Plus suns spent on fun games. Use it to calibrate difficulty and scoring.", inputSchema: { type: "object", properties: { days: { type: "number", description: "Look back this many days (default 7, max 90)" }, game: { type: "string", description: "One game id, e.g. raidziu-rubai" } } }, annotations: { readOnlyHint: true } },
  { name: "reading_report", title: "Kid tablet: reading progress", description: "The reading games (skaitymas, skaityk, rašyk, dėliok; their own detailed log): totals, week by week, per level with early-vs-late trend (progress or regress), time of day (best and worst), weekday, fatigue inside a session, weakest items, items learned and items slipped. Times in Europe/Madrid.", inputSchema: { type: "object", properties: { days: { type: "number", description: "Look back this many days (default 90, max 365)" } } }, annotations: { readOnlyHint: true } },
  { name: "learning_plan", title: "Kid tablet: learning plan", description: "The parent's learning plan for the Ponas tablet. Without plan: shows it. With plan (owner's words only): replaces it. plan = { focus: [{ game, mode?, mult (1-3, sun bonus), note? }], note?, cfg?: { playSec (play per sun, default 120), learnSec (min. learning per sun, 120), perSun (pluses per sun, 6), dayMax (20), start (3), enforce (true), restBad (rest when this many of the last 5 questions end in a bad apple, 3), restMin (that game rests, 10), learnMin (the moon: learning minutes in one go, 10), bonusSec (moon sinks back per first-try answer, 15), learnMaxMin (moon's most minutes, 30), restAllMin (a second rest in 30 min rests all learning, 15; 0 = off) } }. Focus lessons fill the sun mult× faster and their time cap is mult× looser. The tablet picks it up when online.", inputSchema: { type: "object", properties: { plan: { type: "object" } } } },
  { name: "video_library", title: "Kid tablet videos: show all", description: "The curated YouTube library on the Ponas kid tablet: time limits, themes (tabs), series, and every video with its id, channel and length; hidden ones are marked. Read it before arranging anything.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "video_add", title: "Kid tablet videos: add", description: "Adds YouTube videos or whole playlists the owner chose for their child (only what the owner asked for or approved). Titles, covers and lengths come from YouTube. A playlist becomes its own series; a single video joins its channel's series or starts one. Sending a playlist again adds its new videos. theme / series put everything there instead.", inputSchema: { type: "object", properties: { links: { type: "array", items: { type: "string" }, description: "YouTube video or playlist links, ≤ 50" }, theme: { type: "string", description: "Theme id, e.g. filmukai, muzika, pamokeles" }, series: { type: "string", description: "Existing series id" } }, required: ["links"] } },
  { name: "video_organize", title: "Kid tablet videos: arrange", description: "Groups and changes the kid tablet's video library. ops run in order, all or nothing: {op:'theme',id,title,emoji,color:'#RRGGBB',position} adds or changes a tab; {op:'delete_theme',id,move_to?}; {op:'series',id,title,theme,cover_video?,position} adds or changes a series; {op:'delete_series',id,move_to?}; {op:'move',videos:[ids],series}; {op:'order',series,videos:[ids in order]}; {op:'video',id,title?,embeddable?} (embeddable false = open as a YouTube page); {op:'hide'|'show',videos:[ids]}; {op:'limits',session_min?,day_min?,break_min?}. ids of themes and series: lowercase letters, digits, dashes. Titles in Lithuanian. The tablet shows changes the next time the video page opens.", inputSchema: { type: "object", properties: { ops: { type: "array", items: { type: "object" } } }, required: ["ops"] } },
  { name: "filmai_find", title: "Films: look up by name", description: "Looks up to 40 film or series names at once in the owner's index (filmai.in, about 31,000 films and 10,000 series). The index has LITHUANIAN names ('Krikštatėvis 1972', not 'The Godfather'), plus the original names Kino has met so far. Add the year. Each hit: id | name (year) | kind | IMDb rating | genres | plot start. Not found by a foreign name doesn't mean it isn't there: bookmark it by name instead (filmai_bookmark).", inputSchema: { type: "object", properties: { names: { type: "array", items: { type: "string" } } }, required: ["names"] }, annotations: { readOnlyHint: true } },
  { name: "filmai_search", title: "Films: browse the index", description: "Filters the whole index by words of the Lithuanian title, genre, years, rating and plot words. Names, genres and plots are Lithuanian (genres: Dramos, Komedijos, Trileriai, Veiksmo, Nuotykiai, Romantiniai, Kriminaliniai, Fantastiniai, Mistiniai, Moksliniai (sci-fi), Siaubo, Šeimai, Animaciniai, Dokumentika, Istoriniai, Biografiniai, Kariniai, Muzika, Sportas, Vesternai).", inputSchema: { type: "object", properties: { query: { type: "string", description: "Words of the title, all must match" }, plot_words: { type: "array", items: { type: "string" }, description: "Lithuanian word stems, any may match in plot or title, e.g. ['laiv','jūr']" }, kind: { type: "string", enum: ["movie", "series"] }, genre: { type: "string" }, year_from: { type: "number" }, year_to: { type: "number" }, min_rating: { type: "number" }, min_minutes: { type: "number", description: "Film or episode length; titles without a known length are left out" }, max_minutes: { type: "number" }, sort: { type: "string", enum: ["new", "rating", "year"] }, offset: { type: "number" }, limit: { type: "number", description: "≤ 200, default 60" }, full: { type: "boolean", description: "Whole plots" } } }, annotations: { readOnlyHint: true } },
  { name: "filmai_bookmark", title: "Films: bookmarks and tags", description: "Changes the owner's one bookmark list, shared by all their apps. Up to 300 titles per call. mode add (default): bookmark, adding tags to those already there; set_tags: replace the tags; remove_tags: take the given tags off, keep the bookmark; delete: remove the bookmark. An item is an id, or in mode add a name in any language with a year: Kino then finds it on filmai.in the next time the owner opens it. Tags apply to every item, an item can have its own too. note: one short line on why it fits. minutes: its length (film, or one episode), saved with it. kid_fit 1-5 and kid_note: how good for the 6-year-old and why. Tag suggestions the owner has not chosen themselves 'to review': Kino then shows them as swipe cards to keep, drop ('not for us'), ban or mark as watched. Lists are tags: 'kid alone', 'family', 'Me'; add the one a suggestion is meant for and Kino keeps it there. Banned titles are never added; dropped ones are not added again with 'to review'.", inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string", description: "m… or s… id" }, name: { type: "string", description: "Instead of id: original or Lithuanian name" }, year: { type: "number" }, tags: { type: "array", items: { type: "string" } }, note: { type: "string" }, minutes: { type: "number", description: "Optional length: the film, or one episode" }, kid_fit: { type: "number", description: "Optional 1-5: how good for the family's 6-year-old (5 great, 4 fine, 3 with a parent, 2 better at 8+, 1 not for 6). Judge fear, violence, death, crude jokes; dated things like smoking don't count against it" }, kid_note: { type: "string", description: "Why, in a few words: what to watch out for" } } } }, tags: { type: "array", items: { type: "string" } }, mode: { type: "string", enum: ["add", "set_tags", "remove_tags", "delete"] } }, required: ["items"] } },
  { name: "filmai_library", title: "Films: bookmarks and history", description: "The owner's tags, bookmarks, banned and dropped titles and watch history. Read it before suggesting anything; never suggest banned or dropped titles. tag: only bookmarks with that tag.", inputSchema: { type: "object", properties: { tag: { type: "string" } } }, annotations: { readOnlyHint: true } },
  { name: "filmai_refresh_index", title: "Films: get new titles", description: "Asks for the newest titles from filmai.in. filmai.in answers only phones and home computers, so Kino does it the next time the owner opens it, and once a day by itself. Tells when it last ran.", inputSchema: { type: "object", properties: {} } },
  { name: "filmai_import", title: "Films: load index rows", description: "For scripts: saves up to 1,000 index rows from a dump file.", inputSchema: { type: "object", properties: { rows: { type: "array", items: { type: "object" } } }, required: ["rows"] } },
  { name: "filmai_set_minutes", title: "Films: lengths", description: "Saves how long titles are, in minutes: the whole film, or one typical episode of a series. Kino filters by it. Use your own knowledge for titles filmai_library shows as 'length ?'; filmai.in's runtime replaces it when the owner opens a title. Up to 500 at once.", inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string", description: "m… or s… id" }, minutes: { type: "number", description: "Film length, or one episode" } }, required: ["id", "minutes"] } } }, required: ["items"] } },
  { name: "filmai_sizes", title: "Films: file sizes", description: "For the collector script (domains/kino/README.md): saves file sizes and answers which titles to look up next.", inputSchema: { type: "object", properties: { rows: { type: "array", items: { type: "object" } }, limit: { type: "number", description: "How many next ids, ≤ 200" } } } },
  { name: "issue_kino_link", title: "Make a Kino link", description: "Makes a new device link to the owner's film app Kino (/kino?t=…) and returns the clickable URL, shown once. The owner opens it on the phone and adds it to the Home Screen.", inputSchema: { type: "object", properties: { name: { type: "string", description: "Which device" } } } },
  { name: "issue_hike_link", title: "Make a hike link", description: "Makes a new device link to the family hike map (/hike#t=…): the trail, the kid's Z1 live, finds and photos. Returns the clickable URL, shown once.", inputSchema: { type: "object", properties: { name: { type: "string", description: "Which device" } } } },
  { name: "hike_remote", title: "Z1: control the hike app", description: remoteHelp, inputSchema: { type: "object", properties: { action: { type: "string", enum: ["status", "result", ...remoteActions] }, x: { type: "number", description: "0 = left, 1 = right" }, y: { type: "number", description: "0 = top, 1 = bottom" }, x2: { type: "number" }, y2: { type: "number" }, code: { type: "string", description: "js: the code to run" }, lines: { type: "number", description: "logs: how many, default 200" }, id: { type: "string", description: "result: which command" } }, required: ["action"] } },
  { name: "hike_finds", title: "Z1: what the kid found", description: "What the kid documented with the hike app: monuments on the campsite map (sculptures, plants, animals, things, each with a photo and a place), plants and animals ticked in Gamta, and other photos. Without photo: the list. With photo: that picture, to look at and identify.", inputSchema: { type: "object", properties: { photo: { type: "string", description: "A photo id from the list" }, days: { type: "number", description: "How far back, default 30" } } }, annotations: { readOnlyHint: true } },
  { name: "camper_status", title: "Z1: app version", description: "The camper's Z1 wall screen: online or not, last seen, installed app version and what its updater says. No readings.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "camper_update", title: "Z1: update now", description: "Tells the Z1 to check for a new camper app release and install it now. It also does this by itself every 6 hours. Check the result with camper_status.", inputSchema: { type: "object", properties: {} } },
  { name: "camper_logs", title: "Z1: app log", description: "The Z1 camper app's own log, newest lines last: crashes, warnings, what the controller did. Sent every minute while online.", inputSchema: { type: "object", properties: { hours: { type: "number", description: "How far back, default 24" }, errors_only: { type: "boolean", description: "Only warnings, errors and crashes" }, tag: { type: "string", description: "Camper, dictaphone, camper-update, camper-log, AndroidRuntime (crashes) …" }, q: { type: "string", description: "Text to look for" }, limit: { type: "number", description: "≤ 1000, default 200" } } }, annotations: { readOnlyHint: true } },
  { name: "issue_agent_token", title: "Make an agent token", description: "Makes a new revocable token for one agent, app or device (one per agent), shown once, plus the ready connector URL. Give the owner the URL; never ask them to set it up by hand.", inputSchema: { type: "object", properties: { name: { type: "string", description: "Who it's for, e.g. 'claude-voice', 'grocery-phone'" } }, required: ["name"] } },
];

export interface AgentCtx {
  agent: string;
  baseUrl: string;
}

function toResult(r: AgentReply): McpResult {
  const content: McpContent[] = [];
  for (const im of r.images ?? []) {
    if (im.before) content.push({ type: "text", text: im.before });
    content.push({ type: "image", data: im.image.base64, mimeType: im.image.mimeType });
  }
  if (r.text) content.push({ type: "text", text: r.text });
  return { content, isError: false };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const briefArgs = (a: Record<string, unknown>): BriefArgs => ({
  lat: num(a.lat),
  lng: num(a.lng),
  label: typeof a.label === "string" ? a.label : undefined,
  use_cases: Array.isArray(a.use_cases) ? a.use_cases.filter((x): x is string => typeof x === "string") : undefined,
  page_size: num(a.page_size),
});

export async function callAgentTool(name: string, args: Record<string, unknown>, ctx: AgentCtx): Promise<McpResult> {
  try {
    switch (name) {
      case "get_travel_state":
        return textResult(travelText(await getTravelState()));
      case "set_location":
        return textResult(await setLocation(args));
      case "index_area": {
        let lat = num(args.lat);
        let lng = num(args.lng);
        if (lat === undefined || lng === undefined) {
          const s = await getTravelState();
          if (!s.target) return textResult("No location known: pass lat/lng.", undefined, true);
          ({ lat, lng } = s.target);
        }
        const radius = Math.min(150, Math.max(1, num(args.radius_km) ?? 30));
        const id = newCorrelationId();
        const p = await indexArea({ lat, lng }, radius, id, 45_000, args.refresh === true);
        return textResult(
          `Index ${radius} km around ${lat.toFixed(4)},${lng.toFixed(4)} (job ${id}): ${p.cells} cells — ${p.fresh.length} already fresh, ${p.fetched.length} fetched now (${p.fetched.reduce((s, r) => s + r.count, 0)} places), ${p.failed.length} failed${p.failed.length ? ` (${p.failed.map((f) => `${f.cell}: ${f.error}`).join("; ")})` : ""}, ${p.missing.length} still missing${p.missing.length ? " — call index_area again" : ""}.`,
          { job: id, cells: p.cells, fresh: p.fresh.length, fetched: p.fetched.length, failed: p.failed.length, missing: p.missing.length },
        );
      }
      case "preview_briefs": {
        const r = await previewBriefs(briefArgs(args));
        return textResult(r.text, { preview: r.runId });
      }
      case "get_briefs":
        return toResult(await pullBriefs({ ...briefArgs(args), owner_approved: args.owner_approved }, ctx.agent, ctx.baseUrl));
      case "submit_results":
        return toResult(await submitResults(args.brief_id, args.results, ctx.agent));
      case "fetch_page":
        return toResult(await fetchPageForAgent(args.run_id, args.url));
      case "fetch_image":
        return toResult(await fetchImageForAgent(args.run_id, args.url));
      case "finish_run": {
        const r = await finishRun(args, ctx.baseUrl);
        return textResult(r.text, r.log);
      }
      case "preview_discover":
      case "discover": {
        const r = await discoverPrompt({ ...briefArgs(args), count: num(args.count), radius_km: num(args.radius_km), owner_approved: args.owner_approved }, ctx.agent, ctx.baseUrl, { preview: name === "preview_discover" });
        return textResult(r.text, name === "discover" ? { run_id: r.runId, use_cases: r.useCases } : undefined);
      }
      case "submit_discoveries": {
        const r = await submitDiscoveries(args.run_id, args.use_case, args.places, ctx.agent);
        return textResult(r.text, { saved: r.saved, on_map: r.onMap, not_on_map: r.offMap, skipped: r.skipped });
      }
      case "get_pull": {
        const r = await loadPayload(typeof args.run_id === "string" && args.run_id ? args.run_id : null, ctx.agent);
        return r ? textResult(`(${r.id})\n${r.text}`) : textResult("No stored pull text (only pulls built by get_briefs have one).", undefined, true);
      }
      case "get_run": {
        const r = await runStatus(args.run_id, ctx.baseUrl);
        return textResult(r.text, r.log);
      }
      case "get_rules": {
        if (typeof args.slug === "string" && args.slug) {
          const r = await currentRule(args.slug);
          return textResult(`${r.slug} v${r.version} · ${r.hash} (by ${r.createdBy}, ${r.createdAt.slice(0, 16)}${r.note ? `: ${r.note}` : ""})\n\n${r.body}${r.config ? `\n\nconfig:\n${JSON.stringify(r.config, null, 1)}` : ""}`, r);
        }
        const all = await listRules();
        const tree = buildUseCaseTree(all.filter((r) => r.layer === "usecase"));
        const line = (r: (typeof all)[number], depth = 0) => `${"  ".repeat(depth)}${r.slug} — ${r.title} — v${r.version} · ${r.hash} (by ${r.createdBy})`;
        const lines = [...all.filter((r) => r.layer !== "usecase").map((r) => line(r)), "use cases (tree):", ...tree.map((e) => `${line(e.item, e.depth + 1)}${e.runs ? "" : " [group]"}`)];
        return textResult(lines.join("\n"), { rules: all.map((r) => ({ slug: r.slug, layer: r.layer, title: r.title, parent: r.config?.parent ?? null, version: r.version, hash: r.hash, createdBy: r.createdBy, note: r.note, createdAt: r.createdAt })) });
      }
      case "rule_history": {
        const h = await ruleHistory(String(args.slug ?? ""));
        return textResult(h.versions.map((v) => `${v.version === h.current ? "→" : " "} v${v.version} · ${v.hash} · ${v.createdBy} · ${v.createdAt.slice(0, 16)} · ${v.note ?? ""}`).join("\n"), h);
      }
      case "update_rule": {
        const r = await saveRule(String(args.slug ?? ""), { body: typeof args.body === "string" ? args.body : undefined, config: args.config, title: typeof args.title === "string" ? args.title : undefined }, `agent:${ctx.agent}`, String(args.note ?? ""));
        return textResult(`Saved ${r.slug} v${r.version} · ${r.hash}. It applies from the next preview_briefs.`, { slug: r.slug, version: r.version, hash: r.hash });
      }
      case "explore_brief": {
        const t = await getTravelState();
        return textResult(await exploreBrief(args, t.estimate ? { lat: t.estimate.lat, lng: t.estimate.lng, label: "best guess" } : null));
      }
      case "explore_push": {
        const r = await explorePush(args.places, `agent:${ctx.agent}`);
        return textResult(pushText(r), r, !r.saved && !r.removed);
      }
      case "list_users": {
        const users = await listUsers();
        return textResult(users.map((u) => `${u.name ?? "(no name)"} — ${u.email}`).join("\n") || "No users yet.", { users: users.map((u) => ({ name: u.name, email: u.email })) });
      }
      case "issue_login_link": {
        const r = await mintLoginLink(typeof args.who === "string" ? args.who : undefined, ctx.baseUrl);
        return textResult(`Login link for ${r.user} (single use, valid until ${r.expiresAt.slice(0, 10)}):\n${r.url}`, r);
      }
      case "issue_grocery_link": {
        const r = await createFamilyLink(typeof args.name === "string" ? args.name : undefined, `mappal-agent:${ctx.agent}`, ctx.baseUrl);
        return textResult(`Grocery list link "${r.link.name}" (shown once; open it on the phone, then Add to Home Screen):\n${r.url}`, r);
      }
      case "learning_report": {
        return textResult(await learningReport(Number(args.days) || 7, typeof args.game === "string" ? args.game : undefined));
      }
      case "reading_report":
        return textResult(await readingReport(Number(args.days) || 90));
      case "learning_plan": {
        if (args.plan !== undefined) {
          const p = await setPlan(args.plan, `agent:${ctx.agent}`);
          return textResult(`Learning plan saved (the tablet picks it up when online):\n${JSON.stringify(p, null, 1)}`, p);
        }
        const c = await currentPlan();
        return textResult(`Learning plan (${c.updatedAt ? `changed ${c.updatedAt.toISOString().slice(0, 16)} by ${c.updatedBy}` : "not set yet"}):\n${JSON.stringify(c.plan, null, 1)}`, c.plan);
      }
      case "video_library":
        return textResult(await videoLibraryText());
      case "video_add": {
        const links = Array.isArray(args.links) ? args.links.filter((l): l is string => typeof l === "string") : [];
        const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
        const added = await addVideos(links.join("\n"), { theme: str(args.theme), series: str(args.series), by: `agent:${ctx.agent}` });
        return textResult(addedText(added), { added });
      }
      case "video_organize":
        return textResult((await organizeVideos(args.ops)).join("\n"));
      case "filmai_search":
        return textResult(await agentSearch(args));
      case "filmai_bookmark":
        return textResult(await agentBookmark(args, ctx.agent));
      case "filmai_find":
        return textResult(await agentFind(args));
      case "filmai_library":
        return textResult(await agentLibrary(args));
      case "filmai_set_minutes":
        return textResult(await agentMinutes(args));
      case "filmai_refresh_index":
        return textResult(await agentRefresh());
      case "filmai_import":
        return textResult(await agentImport(args));
      case "filmai_sizes": {
        const r = await agentSizes(args);
        return textResult(`${r.saved} saved, ${r.checked} titles have sizes.`, r);
      }
      case "issue_kino_link": {
        const r = await kinoLink(typeof args.name === "string" ? args.name : "", ctx.baseUrl);
        return textResult(`Kino link "${r.name}" (shown once; open it on the phone in Safari, then Share → Add to Home Screen):\n${r.url}`, r);
      }
      case "issue_hike_link": {
        const r = await hikeLink(typeof args.name === "string" ? args.name : "", ctx.baseUrl);
        return textResult(`Hike link "${r.name}" (shown once; open it on the phone, then Share → Add to Home Screen):\n${r.url}`, r);
      }
      case "hike_remote": {
        const r = await runRemote(args, `agent:${ctx.agent}`);
        const out = textResult(r.text || (r.ok ? "Done." : "Failed."), undefined, !r.ok);
        if (r.jpeg) out.content.unshift({ type: "image", data: Buffer.from(r.jpeg).toString("base64"), mimeType: "image/jpeg" });
        return out;
      }
      case "hike_finds": {
        const r = await hikeFinds(args), out = textResult(r.text, undefined, !r.ok);
        if (r.jpeg) out.content.unshift({ type: "image", data: Buffer.from(r.jpeg).toString("base64"), mimeType: "image/jpeg" });
        return out;
      }
      case "camper_status": {
        const r = await camperAppStatus();
        return textResult(appStatusText(r), r);
      }
      case "camper_update": {
        const r = await requestCamperUpdate(`agent:${ctx.agent}`);
        return textResult(`${r.queued ? "Update check sent." : "NOT sent."} ${appStatusText(r.status)}`, r, !r.queued);
      }
      case "camper_logs": {
        const rows = await camperLogs({
          since: new Date(Date.now() - (num(args.hours) ?? 24) * 3600_000),
          errorsOnly: args.errors_only === true,
          tag: typeof args.tag === "string" ? args.tag : undefined,
          q: typeof args.q === "string" ? args.q : undefined,
          limit: Math.min(1000, num(args.limit) ?? 200),
        });
        return textResult(rows.length ? logsText(rows) : "No log lines match (the Z1 sends logs from app 1.21 on).");
      }
      case "issue_agent_token": {
        const r = await mintAgentToken(String(args.name ?? ""), ctx.baseUrl);
        return textResult(`Token for "${r.name}" (shown once, revoke on /agent/tokens):\n${r.token}\nConnector URL: ${r.mcpUrl}`, r);
      }
      case "restore_rule": {
        const r = await restoreRule(String(args.slug ?? ""), Number(args.version), `agent:${ctx.agent}`);
        return textResult(`${r.slug} is now v${r.version} (a copy of v${args.version}) · ${r.hash}.`);
      }
    }
    return textResult(`Unknown tool ${name}`, undefined, true);
  } catch (err) {
    if (err instanceof RunError || err instanceof RuleError) return textResult(err.message, undefined, true);
    throw err;
  }
}

const DEF: McpServerDef<AgentCtx> = { info: INFO, instructions: INSTRUCTIONS, tools: TOOLS, call: callAgentTool };

export function baseUrlOf(req: Request) {
  const url = new URL(req.url);
  return `${req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host}`;
}

export async function agentMcpHandler(req: Request, token: string | undefined): Promise<Response> {
  const agent = await agentFromToken(token);
  return serveMcp(req, DEF, agent ? { agent, baseUrl: baseUrlOf(req) } : null);
}

/** REST twin: POST /api/agent/v1/<tool> with the tool's arguments as JSON; Authorization: Bearer <token>. */
export async function agentRestHandler(req: Request, tool: string): Promise<Response> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? undefined;
  const agent = await agentFromToken(token);
  if (!agent) return Response.json({ error: "Unauthorized: Authorization: Bearer <agent token>" }, { status: 401 });
  if (!TOOLS.some((t) => t.name === tool)) return Response.json({ error: `Unknown tool ${tool}`, tools: TOOLS.map((t) => t.name) }, { status: 404 });
  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    return Response.json(await callAgentTool(tool, args, { agent, baseUrl: baseUrlOf(req) }), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export const AGENT_TOOLS = TOOLS;
