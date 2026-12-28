// Retro — old console games (Sega Mega Drive / Master System / Game Gear, NES, SNES, Game Boy)
// in the open-source EmulatorJS, driven by the phone pads. You pick a game file stored on this
// device; nothing is uploaded and no games ship with the app. Best on the Mac: with the Mac as host
// its picture streams to the Freestyle.
(function () {
  var CDN = "https://cdn.emulatorjs.org/stable/data/";
  var CORES = { md: "segaMD", gen: "segaMD", smd: "segaMD", bin: "segaMD", sms: "segaMS", gg: "segaGG", nes: "nes", sfc: "snes", smc: "snes", gb: "gb", gbc: "gb", gba: "gba" };
  // EmulatorJS RetroPad indices.
  var MAP = { b: 0, y: 1, start: 3, up: 4, down: 5, left: 6, right: 7, a: 8, x: 9 };

  PlayConsole.register({
    id: "retro", icon: "👾", color: "#3e93ff", min: 1, max: 2,
    title: { lt: "Senieji žaidimai", en: "Retro games" },
    layout: "classic", layouts: ["classic"], labels: { a: "A", b: "B" },
    create: function (api) {
      var box = document.getElementById("retro"), file = document.getElementById("romfile"), started = false, held = [{}, {}], t = 0;
      box.style.display = "block";
      document.getElementById("retroQuit").onclick = function () { api.quit(); };
      file.value = "";
      file.onchange = function () {
        var f = file.files && file.files[0]; if (!f) return;
        var ext = (f.name.split(".").pop() || "").toLowerCase();
        var core = CORES[ext] || (ext === "zip" ? "segaMD" : null);
        if (!core) { api.toast(api.t("Nežinomas failo tipas", "Unknown file type")); return; }
        started = true;
        window.EJS_player = "#game"; window.EJS_core = core; window.EJS_gameUrl = URL.createObjectURL(f); window.EJS_gameName = f.name.replace(/\.[^.]+$/, "");
        window.EJS_pathtodata = CDN; window.EJS_startOnLoaded = true; window.EJS_color = "#7c5cff"; window.EJS_language = "en-US";
        window.EJS_onGameStart = function () {
          var c = document.querySelector("#game canvas"); if (c) api.streamCanvas(c);
        };
        var s = document.createElement("script"); s.src = CDN + "loader.js"; s.onerror = function () { api.toast(api.t("Emuliatorius neįsikėlė (reikia interneto pirmą kartą)", "Emulator didn't load (needs internet the first time)")); }; document.body.appendChild(s);
        document.querySelector("#retro .bar label").style.display = "none";
      };
      function update(dt) {
        t += dt;
        var emu = window.EJS_emulator, gm = emu && emu.gameManager;
        for (var n = 0; n < 2; n++) {
          var inp = api.input(n);
          if (inp.pressed.start && inp.b.b && inp.b.a) { api.quit(); return; }
          if (!gm) continue;
          for (var k in MAP) { var on = !!inp.b[k]; if (held[n][k] !== on) { held[n][k] = on; try { gm.simulateInput(n, MAP[k], on ? 1 : 0); } catch (e) { /* not ready */ } } }
        }
      }
      function draw(g) {
        g.fillStyle = "#000"; g.fillRect(0, 0, api.W, api.H);
        if (!started) {
          g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "bold 20px system-ui";
          g.fillText(api.t("Pasirink žaidimo failą šiame įrenginyje", "Choose a game file on this device"), api.W / 2, 150);
          g.font = "13px system-ui"; g.fillStyle = "#a9a3c9";
          g.fillText(api.t("Nemokami „homebrew“ žaidimai: itch.io (Mega Drive, NES)", "Free homebrew games: itch.io (Mega Drive, NES)"), api.W / 2, 180);
          g.fillText(api.t("Išeiti: START + A + B pultelyje", "Leave: START + A + B on the pad"), api.W / 2, 204);
          g.textAlign = "left";
        }
      }
      return {
        update: update, draw: draw,
        end: function () {
          box.style.display = "none";
          // EmulatorJS has no clean shutdown: reload the screen (pads reconnect by themselves).
          if (started) setTimeout(function () { location.reload(); }, 50);
        },
      };
    },
  });
})();
