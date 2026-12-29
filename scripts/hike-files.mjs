// Lists public/hike (path → SHA-1) in public/hike/files.json. The Z1's hike app compares it with what it has and downloads
// only what changed. Run after every change there: npm run hike:files (domains/hike/test/files.test.ts fails when forgotten).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "hike");
const out = path.join(root, "files.json");
const API = 1; // = WebFiles.API of the oldest app that can run this page
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = Object.fromEntries(walk(root).map((f) => path.relative(root, f).split(path.sep).join("/")).filter((f) => !["files.json", "sw.js"].includes(f) && !path.basename(f).startsWith(".")).sort()
  .map((f) => [f, createHash("sha1").update(readFileSync(path.join(root, f))).digest("hex")]));
const old = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
const same = old.api === API && JSON.stringify(old.files) === JSON.stringify(files);
if (process.argv.includes("--check")) { if (!same) { console.error("files.json is out of date: npm run hike:files"); process.exit(1); } }
else if (!same) { writeFileSync(out, JSON.stringify({ v: Math.floor(Date.now() / 1000), api: API, files })); console.log("files.json updated,", Object.keys(files).length, "files"); }
