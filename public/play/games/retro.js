// Retro — old console games (Sega Mega Drive / Master System / Game Gear, NES, SNES, Game Boy)
// in the open-source EmulatorJS, driven by the phone pads. Game files you add stay on this device
// (a library in the browser's storage); nothing is uploaded and no games ship with the app.
// Leaving saves where you were ("Continue"). On the pad: START+X saves, START+Y loads,
// START+A+B leaves. Best on the Mac: with the Mac as host its picture streams to the Freestyle.
(function () {
  var CDN = "https://cdn.emulatorjs.org/stable/data/";
  var CORES = { md: "segaMD", gen: "segaMD", smd: "segaMD", bin: "segaMD", sms: "segaMS", gg: "segaGG", nes: "nes", sfc: "snes", smc: "snes", gb: "gb", gbc: "gb", gba: "gba" };
  var SYSTEM = { segaMD: "Mega Drive", segaMS: "Master System", segaGG: "Game Gear", nes: "NES", snes: "SNES", gb: "Game Boy", gba: "GBA" };
  // EmulatorJS RetroPad indices. On the Mega Drive our Y/B/A buttons are its A/B/C.
  var MAP = { b: 0, y: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7, a: 8, x: 9 };

  // ---------- library (IndexedDB, store "roms": name -> { name, core, size, added, blob }) ----------
  function store(mode) { return PlayNet.idb().then(function (db) { return db.transaction("roms", mode).objectStore("roms"); }); }
  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function within(p, ms) { return Promise.race([p, new Promise(function (res, rej) { setTimeout(function () { rej(new Error("slow")); }, ms); })]); }
  function listRoms() { return within(store("readonly"), 2500).then(function (s) { return req(s.getAll()); }).then(function (l) { return (l || []).sort(function (a, b) { return (b.played || b.added) - (a.played || a.added); }); }).catch(function () { return []; }); }
  // Stored as plain bytes: Safari refuses to keep a File/Blob in IndexedDB.
  function putRom(r) {
    var rec = { name: r.name, core: r.core, size: r.size, added: r.added, played: r.played };
    var bytes = r.buf ? Promise.resolve(r.buf) : r.blob.arrayBuffer ? r.blob.arrayBuffer() : new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsArrayBuffer(r.blob); });
    return bytes.then(function (b) { r.buf = b; rec.buf = b; return store("readwrite"); }).then(function (s) { return req(s.put(rec, rec.name)); });
  }
  // Fresh bytes for the emulator; a file Safari saved earlier can be unreadable later.
  function bytesOf(r) {
    if (r.buf) return Promise.resolve(r.buf);
    if (!r.blob) return Promise.reject(new Error("no data"));
    return (r.blob.arrayBuffer ? r.blob.arrayBuffer() : new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsArrayBuffer(r.blob); }))
      .then(function (b) { if (!b || !b.byteLength) throw new Error("empty"); r.buf = b; return b; });
  }
  function delRom(name) { return store("readwrite").then(function (s) { return req(s.delete(name)); }).then(function () { return PlayNet.kvSet("rstate:" + name, null); }); }

  PlayConsole.register({
    id: "retro", icon: "👾", color: "#3e93ff", min: 1, max: 2,
    title: { lt: "Senieji žaidimai", en: "Retro games" },
    layout: "classic", layouts: ["classic"], labels: { a: "A", b: "B", select: "Select" },
    create: function (api) {
      var box = document.getElementById("retro"), lib = document.getElementById("lib"), file = document.getElementById("romfile");
      var playing = null, held = [{}, {}], sel = 0, roms = [], states = {}, combo = 0;
      box.style.display = "block"; box.classList.remove("on");
      var canAdd = !/Tizen|SMART-TV/i.test(navigator.userAgent);
      document.getElementById("retroAdd").style.display = canAdd ? "" : "none";
      document.getElementById("retroQuit").onclick = function () { api.quit(); };
      document.getElementById("retroSave").onclick = saveState;
      document.getElementById("retroLoad").onclick = loadState;
      file.value = "";
      file.onchange = function () {
        var f = file.files && file.files[0]; if (!f) return;
        var ext = (f.name.split(".").pop() || "").toLowerCase();
        var core = CORES[ext] || (ext === "zip" ? "segaMD" : null);
        if (!core) { api.toast(api.t("Nežinomas failo tipas", "Unknown file type")); return; }
        var rom = { name: f.name.replace(/\.[^.]+$/, ""), core: core, size: f.size, added: Date.now(), blob: f };
        // Play it right away; it is also kept in the library for next time.
        api.toast(api.t("Pridėta: ", "Added: ") + rom.name);
        roms = roms.filter(function (r) { return r.name !== rom.name; }); roms.unshift(rom); // listed even if saving fails
        putRom(rom).catch(function (e) { api.toast(api.t("Nepavyko išsaugoti bibliotekoje, bet žaidžiama", "Couldn't keep it in the library, playing anyway")); console.warn(e); });
        start(rom, false);
      };
      function refresh() {
        return listRoms().then(function (l) {
          var mem = roms.filter(function (r) { return !l.some(function (x) { return x.name === r.name; }); });
          roms = mem.concat(l);
          return Promise.all(l.map(function (r) { return PlayNet.kvGet("rstate:" + r.name).then(function (s) { states[r.name] = !!s; }); }));
        }).then(render);
      }
      function items() {
        var out = [];
        roms.forEach(function (r) { if (states[r.name]) out.push({ rom: r, resume: true }); out.push({ rom: r }); });
        return out;
      }
      function render() {
        if (playing) return;
        var list = items(); sel = Math.min(sel, Math.max(0, list.length - 1));
        lib.innerHTML = "<h2>👾 " + api.t("Senieji žaidimai", "Retro games") + "</h2>" + (list.length ? "" : "<p>" + api.t("Dar nėra žaidimų. Pridėk žaidimo failą (pvz. nemokamą „homebrew“ iš itch.io). Jis lieka šiame įrenginyje.", "No games yet. Add a game file (e.g. a free homebrew game from itch.io). It stays on this device.") + "</p>");
        list.forEach(function (it, i) {
          var b = document.createElement("button"); b.className = "item" + (i === sel ? " sel" : "");
          b.innerHTML = (it.resume ? "⏯ " + api.t("Tęsti ", "Continue ") : "▶ ") + esc(it.rom.name) + " <small>" + (SYSTEM[it.rom.core] || it.rom.core) + "</small>";
          b.onclick = function () { start(it.rom, !!it.resume); };
          var del = document.createElement("span"); del.className = "del"; del.textContent = "🗑"; del.title = "Remove";
          del.onclick = function (e) { e.stopPropagation(); if (confirm(api.t("Pašalinti ", "Remove ") + it.rom.name + "?")) delRom(it.rom.name).then(refresh); };
          if (!it.resume) b.appendChild(del);
          lib.appendChild(b);
        });
        var hint = document.createElement("p"); hint.className = "hint";
        hint.textContent = api.t("Pultelis: ▲▼ rinktis, A žaisti, B atgal · žaidžiant START+X išsaugo, START+Y įkelia, START+A+B išeina", "Pad: ▲▼ pick, A play, B back · in a game START+X saves, START+Y loads, START+A+B leaves");
        lib.appendChild(hint);
      }
      function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
      function start(rom, resume) {
        bytesOf(rom).then(function (b) { run(rom, resume, b); }, function () {
          api.toast(api.t("Šio žaidimo failo nebegalima perskaityti — pridėk jį dar kartą", "This saved game file can't be read anymore — add it again"));
          delRom(rom.name).catch(function () { /* ignore */ }).then(function () { roms = roms.filter(function (r) { return r !== rom; }); refresh(); });
        });
      }
      function run(rom, resume, bytes) {
        playing = rom; box.classList.add("on"); lib.innerHTML = "";
        var gameBox = document.getElementById("game");
        gameBox.innerHTML = '<p style="color:#fff;font:600 22px system-ui;text-align:center;margin-top:20%">⏳ ' + api.t("Įkeliamas emuliatorius… (pirmą kartą iki minutės)", "Loading the emulator… (first time up to a minute)") + "</p>";
        setTimeout(function () { if (playing === rom && !(window.EJS_emulator && window.EJS_emulator.started)) api.toast(api.t("Vis dar kraunasi… jei nieko nevyksta, failas gali būti netinkamas", "Still loading… if nothing happens, the file may not be a working game")); }, 45000);
        rom.played = Date.now(); delete rom.blob; putRom(rom).catch(function () { /* ignore */ });
        window.EJS_player = "#game"; window.EJS_core = rom.core; window.EJS_gameUrl = URL.createObjectURL(new Blob([bytes])); window.EJS_gameName = rom.name;
        window.EJS_pathtodata = CDN; window.EJS_startOnLoaded = true; window.EJS_color = "#7c5cff"; window.EJS_language = "en-US";
        window.EJS_onGameStart = function () {
          var c = document.querySelector("#game canvas"); if (c) api.streamCanvas(c);
          if (resume) setTimeout(loadState, 300);
        };
        var s = document.createElement("script"); s.src = CDN + "loader.js"; s.onerror = function () { api.toast(api.t("Emuliatorius neįsikėlė (pirmą kartą reikia interneto)", "Emulator didn't load (needs internet the first time)")); }; document.body.appendChild(s);
      }
      function gm() { var e = window.EJS_emulator; return e && e.gameManager; }
      function saveState() {
        var m = gm(); if (!m || !playing) return Promise.resolve(false);
        try { var st = m.getState(); return PlayNet.kvSet("rstate:" + playing.name, st).then(function () { api.toast(api.t("Išsaugota 💾", "Saved 💾")); return true; }); }
        catch (e) { api.toast(api.t("Nepavyko išsaugoti", "Could not save")); return Promise.resolve(false); }
      }
      function loadState() {
        var m = gm(); if (!m || !playing) return;
        PlayNet.kvGet("rstate:" + playing.name).then(function (st) {
          if (!st) { api.toast(api.t("Nėra išsaugojimo", "No save yet")); return; }
          try { m.loadState(st); api.toast(api.t("Įkelta ⏮", "Loaded ⏮")); } catch (e) { api.toast(api.t("Nepavyko įkelti", "Could not load")); }
        });
      }
      refresh();
      function update(dt) {
        combo -= dt;
        if (!playing) {
          var list = items(), any = function (k) { return api.input(0).pressed[k] || api.input(1).pressed[k]; };
          if (any("down")) { sel = Math.min(list.length - 1, sel + 1); render(); api.sfx("select"); }
          if (any("up")) { sel = Math.max(0, sel - 1); render(); api.sfx("select"); }
          if ((any("a") || any("start")) && list[sel]) start(list[sel].rom, !!list[sel].resume);
          else if (any("b")) api.quit();
          return;
        }
        var m = gm();
        for (var n = 0; n < 2; n++) {
          var inp = api.input(n);
          if (inp.b.start && inp.b.b && inp.b.a) { leave(); return; }
          if (inp.b.start && inp.pressed.x && combo <= 0) { combo = 0.5; saveState(); }
          if (inp.b.start && inp.pressed.y && combo <= 0) { combo = 0.5; loadState(); }
          if (!m) continue;
          for (var k in MAP) { var on = !!inp.b[k]; if (held[n][k] !== on) { held[n][k] = on; try { m.simulateInput(n, MAP[k], on ? 1 : 0); } catch (e) { /* not ready */ } } }
        }
      }
      var leaving = false;
      function leave() { if (leaving) return; leaving = true; saveState().then(function () { api.quit(); }); }
      function draw(g) { g.fillStyle = "#000"; g.fillRect(0, 0, api.W, api.H); }
      return {
        update: update, draw: draw,
        end: function () {
          box.style.display = "none"; box.classList.remove("on");
          // EmulatorJS has no clean shutdown: reload the screen (pads reconnect by themselves).
          if (playing) setTimeout(function () { location.reload(); }, 50);
        },
      };
    },
  });
})();
