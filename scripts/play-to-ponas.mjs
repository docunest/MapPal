// Copies the Play console (public/play) into the Ponas kid-tablet app as the game "konsole"
// (docunest/ANDROID-APPS → ponas/games/konsole). public/play stays the only source: run this after
// changing it, then build and push the Ponas games.
//   node scripts/play-to-ponas.mjs ../android-apps/ponas/games/konsole
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const out = process.argv[2];
if (!out) { console.error("usage: node scripts/play-to-ponas.mjs <ponas/games/konsole>"); process.exit(1); }
const src = "public/play";
// The retro emulator loads from a CDN, which the tablet blocks: left out there.
const games = ["road-rush", "hop-hop", "mole-wars", "camper-quest", "wand-duel", "football", "star-patrol", "light-trails", "petanca", "fishing"];
for (const d of ["js", "games", "vendor"]) mkdirSync(join(out, d), { recursive: true });
for (const f of ["js/net.js", "js/console.js", "vendor/qrcode.min.js", ...games.map((g) => `games/${g}.js`)]) cpSync(join(src, f), join(out, f));
let html = readFileSync(join(src, "screen.html"), "utf8");
html = html.replace(/<div id="retro">[\s\S]*?<\/div><\/div>\n/, "")
  .replace(/<script src="games\/retro\.js"><\/script>\n/, "")
  .replace('<script src="js/net.js"></script>', '<script src="ponas.js"></script>\n<script>localStorage.getItem("play:name") || localStorage.setItem("play:name", "Planšetė");</script>\n<script src="js/net.js"></script>')
  .replace("PlayConsole.boot();", "PlayConsole.boot();")
  .replace('<title>Play screen</title>', '<title>Konsolė</title>')
  .replace("<html lang=\"en\">", "<html lang=\"lt\">");
writeFileSync(join(out, "index.html"), html.replace("<!-- generated -->", "") );
writeFileSync(join(out, "README.md"), "# Konsolė\n\nGenerated from docunest/MapPal `public/play` by `scripts/play-to-ponas.mjs` — don't edit here.\nThe tablet is the screen; phones open https://map-pal-mike-base.vercel.app/play and pick \"Planšetė\".\nSee MapPal `docs/PLAY.md`.\n");
console.log("copied to", out);
