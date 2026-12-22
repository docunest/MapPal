// Collects file sizes for Kino from a home computer (see domains/kino/README.md).
//   KINO_TOKEN_FILE=<file with a MapPal agent token> node domains/kino/scripts/sizes.mjs [how many titles, default 500]
// One lookup at a time with a pause; details only, no video is opened. Stops at the first refusals.
import { readFileSync } from "node:fs";

const WANT = Math.max(1, Number(process.argv[2]) || 500);
const PAUSE = 250;
const KINO = process.env.KINO_URL ?? "https://map-pal-mike-base.vercel.app";
const TOOL = "http://localhost:8099";
const token = readFileSync(process.env.KINO_TOKEN_FILE ?? "", "utf8").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function kino(args) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(`${KINO}/api/agent/v1/filmai_sizes`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(60_000) });
      const j = await r.json();
      if (j.isError === false) return j.structuredContent;
      throw new Error(j.error ?? j.content?.[0]?.text ?? `status ${r.status}`);
    } catch (err) {
      if (k >= 3) throw err;
      await sleep(3000 * (k + 1));
    }
  }
}

/** { fileId: bytes }, or null when filmai.in gave no usable answer. */
async function lookUp(id) {
  const q = id[0] === "m" ? `action=get_vod_info&vod_id=${id.slice(1)}` : `action=get_series_info&series_id=${id.slice(1)}`;
  const hops = await fetch(`${TOOL}/api/try`, { method: "POST", body: JSON.stringify({ path: `/player_api.php?username={u}&password={p}&${q}`, text: true }) }).then((r) => r.json());
  if (hops.error) throw new Error(`Test tool: ${hops.error}`);
  const last = hops.at(-1);
  try {
    const j = JSON.parse(last.text);
    const versions = id[0] === "m" ? (j.movie_data?.versions ?? []) : Object.values(j.episodes ?? {}).flat().flatMap((e) => e.info?.versions ?? []);
    return { ok: true, sizes: Object.fromEntries(versions.map((v) => [v.file_id, v.size_bytes])) };
  } catch {
    return { ok: last?.status === 200 && last.text?.length >= 199_000, sizes: null }; // too long for the tool: skip, not a refusal
  }
}

if (!(await fetch(`${TOOL}/api/state`).then((r) => r.json(), () => ({}))).signedIn) {
  console.error("Start the Xtream test tool and sign in at http://localhost:8099 first.");
  process.exit(1);
}
let done = 0;
let skipped = 0;
let refused = 0;
let { next } = await kino({ limit: Math.min(100, WANT) });
while (next.length && done + skipped < WANT) {
  const rows = [];
  for (const id of next) {
    const r = await lookUp(id);
    if (r.sizes) rows.push({ id, sizes: r.sizes });
    else if (r.ok) {
      rows.push({ id, sizes: {} });
      skipped++;
    }
    else if (++refused >= 5) break;
    if (r.ok && refused) refused--;
    await sleep(PAUSE);
  }
  const r = await kino({ rows, limit: Math.min(100, Math.max(0, WANT - done - rows.length)) });
  done += rows.length;
  console.log(`${done} looked up (${skipped} too long), ${r.checked} titles have sizes`);
  if (refused >= 5) {
    console.error("filmai.in stopped answering. Try again later.");
    process.exit(2);
  }
  next = r.next;
}
