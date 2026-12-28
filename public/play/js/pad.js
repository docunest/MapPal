// Phone controller: on-screen layouts + gyro, sent to the screen over a direct WebRTC data channel.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var me = { id: PlayNet.uid(), name: PlayNet.name(""), kind: PlayNet.guessKind(), role: "pad", room: null, power: "mid", info: {} };
  var lobby, mail, link = null, channel = null, screenId = null, player = null;
  var LAYOUTS = ["classic", "stick", "wheel", "sling", "wand"];
  var layout = "classic", allowed = LAYOUTS.slice(), labels = {};
  var state = { b: {}, x: 0, y: 0, tilt: 0, px: 0.5, py: 0.5, aim: null };
  var lastSent = "", motionOk = false, needsMotionPermission = typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
  // ---------- settings (per phone) ----------
  var DEF = { turn: "cw", lefty: false, size: 1, steer: 45, autogas: false, wandRange: 50, smooth: 0.35, buzz: true };
  var set = Object.assign({}, DEF); try { Object.assign(set, JSON.parse(localStorage.getItem("play:set") || "{}")); } catch (e) { /* ignore */ }
  function saveSet() { localStorage.setItem("play:set", JSON.stringify(set)); }
  var isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var hapt = null;
  // iPhones have no vibration API; tapping a hidden iOS "switch" gives a light haptic tick (iOS 18+).
  function iosTick() {
    if (!hapt) { hapt = document.createElement("label"); hapt.className = "hapt"; hapt.innerHTML = '<input type="checkbox" switch>'; document.body.appendChild(hapt); }
    try { hapt.click(); } catch (e) { /* ignore */ }
  }
  var vibrate = function (ms) {
    if (!set.buzz) return;
    try { if (navigator.vibrate) navigator.vibrate(ms); else if (isIOS) iosTick(); } catch (e) { /* ignore */ }
  };

  // ---------- setup screen ----------
  $("name").value = me.name;
  $("name").addEventListener("input", function () { me.name = $("name").value.trim(); localStorage.setItem("play:name", me.name); });
  $("ver").textContent = "Pad v3.1 · " + me.kind;

  function renderScreens(devices) {
    var screens = devices.filter(function (d) { return d.role === "screen" || d.role === "host"; });
    var last = localStorage.getItem("play:lastScreen");
    var box = $("screens");
    if (!screens.length) { box.innerHTML = '<p class="muted">No screen online yet.</p>'; return; }
    box.innerHTML = "";
    screens.forEach(function (d) {
      var b = document.createElement("button");
      var icon = { mac: "💻", freestyle: "📽️", tablet: "📱", tv: "📺" }[d.kind] || "🖥️";
      b.innerHTML = '<span style="font-size:30px">' + icon + "</span><span>" + esc(d.name) + '<span class="sub">' + (d.role === "host" ? "Mac host" : "screen") + (d.room ? " · " + d.room : "") + "</span></span>";
      if (d.id === last) b.className = "last";
      b.onclick = function () { connect(d.id); };
      box.appendChild(b);
    });
    var q = new URLSearchParams(location.search);
    var want = screens.filter(function (d) { return d.id === q.get("screen") || (q.get("room") && d.room === q.get("room").toUpperCase()); })[0];
    if (!link && want && me.name) connect(want.id);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  lobby = new PlayNet.Lobby(me);
  lobby.on(function (devices, host, failed) { if (failed) { $("screens").innerHTML = '<p class="muted">No internet — the screens list needs it once.</p>'; return; } renderScreens(devices); });
  mail = new PlayNet.Mailbox(me.id);
  mail.on("offer", function (from, data) {
    if (from !== screenId) return;
    // Our year-long certificate: the screen remembers its fingerprint, which later lets us pair with no internet.
    PlayNet.cert().then(function (cert) { if (from === screenId) useLink(PlayNet.answer(mail, from, data, null, cert), true); });
  });
  function useLink(l, online) {
    if (link && link !== l && link.pc) try { link.pc.close(); } catch (e) { /* ignore */ }
    link = l; link.online = online;
    l.channel.then(function (ch) {
      if (link !== l) return;
      channel = ch;
      ch.onopen = onOpen; if (ch.readyState === "open") onOpen();
      ch.onmessage = function (e) { onMessage(JSON.parse(e.data)); };
      ch.onclose = function () {
        if (link !== l) return;
        setStatus("disconnected"); channel = null;
        if (online) setTimeout(function () { if (screenId && link === l) connect(screenId); }, 1500);
        else { setStatus("disconnected — scan the QR again"); setTimeout(function () { if (link === l) leave(); }, 2500); }
      };
    });
    l.pc.onconnectionstatechange = function () { if (link !== l) return; setStatus(l.pc.connectionState); if (l.pc.connectionState === "failed") setStatus("could not link — same Wi-Fi?"); };
  }
  mail.on("bye", function (from) { if (from === screenId) leave(); });
  lobby.start(15000); mail.start(2500);

  function connect(id) {
    if (!me.name) { $("name").focus(); $("name").placeholder = "Type your name first"; return; }
    screenId = id; localStorage.setItem("play:lastScreen", id);
    if (link && link.pc) try { link.pc.close(); } catch (e) { /* ignore */ }
    link = null; channel = null;
    showPad("linking…");
    mail.hurry(20000);
    mail.send(id, "hello", { name: me.name, kind: me.kind }).catch(function () { setStatus("no internet — scan the screen's QR"); });
    // Watchdog: no link after 12 s → ask again (up to 3 times), then say what to try.
    var tries = 0, myLink = null;
    clearInterval(connect.dog);
    connect.dog = setInterval(function () {
      if (screenId !== id || (channel && channel.readyState === "open")) { clearInterval(connect.dog); return; }
      if (++tries > 3) { clearInterval(connect.dog); setStatus("can't reach the screen — same Wi-Fi? reopen Play on the screen"); return; }
      setStatus("linking… try " + (tries + 1));
      if (link && link.pc) try { link.pc.close(); } catch (e) { /* ignore */ }
      link = myLink; channel = null; mail.hurry(20000);
      mail.send(id, "hello", { name: me.name, kind: me.kind }).catch(function () { /* offline */ });
    }, 12000);
  }
  function leave() {
    if (screenId && lobby.online) mail.send(screenId, "bye", {}).catch(function () { /* offline */ });
    screenId = null; if (link) try { link.pc.close(); } catch (e) { /* ignore */ }
    link = null; channel = null;
    $("pad").classList.add("hidden"); $("setup").classList.remove("hidden"); lobby.beat();
  }
  function onOpen() {
    setStatus("connected");
    send({ t: "hello", name: me.name, kind: me.kind });
    PlayNet.localRoute(link.pc).then(function (r) { setStatus("connected" + (r.rtt != null ? " · " + r.rtt + " ms" : "") + " · " + r.kind); });
  }
  function setStatus(s) { $("status").textContent = s; }
  function send(m) { if (channel && channel.readyState === "open") channel.send(JSON.stringify(m)); }

  function onMessage(m) {
    if (m.t === "hi") {
      player = m.player; $("who").textContent = me.name + (player != null ? " · P" + (player + 1) : " · watching");
      $("who").style.background = m.color || "#333";
    } else if (m.t === "layout") {
      allowed = m.allowed && m.allowed.length ? m.allowed : LAYOUTS.slice();
      labels = m.labels || {};
      var picked = localStorage.getItem("play:pick:" + allowed.join(","));
      var want = picked && allowed.indexOf(picked) >= 0 ? picked : m.l;
      if (want && want !== layout) { layout = want; build(); } else build();
    } else if (m.t === "choices") {
      showChoices(m.text, m.choices || []);
    } else if (m.t === "buzz") {
      vibrate(m.ms || 40);
    } else if (m.t === "ping") {
      send({ t: "pong", s: m.s });
    }
  }

  // ---------- sending input ----------
  function flush(force) {
    if (editing) return;
    var msg = { t: "s", b: state.b, x: round(state.x), y: round(state.y), tilt: round(state.tilt), px: round(state.px), py: round(state.py), aim: state.aim };
    var s = JSON.stringify(msg);
    if (s !== lastSent || force) { send(msg); lastSent = s; }
  }
  function round(v) { return Math.round(v * 100) / 100; }
  setInterval(function () { flush(true); }, 250);
  function press(k, on) {
    if (editing) return;
    if (!!state.b[k] === on) return;
    if (on) { state.b[k] = 1; vibrate(12); send({ t: "e", k: "down", b: k }); } else delete state.b[k];
    flush();
  }
  function event(k, data) { if (editing) return; var m = { t: "e", k: k }; for (var p in data) m[p] = data[p]; send(m); vibrate(25); }

  // ---------- layouts ----------
  var area = $("area");
  var cleanup = [];
  var NAMES = { classic: ["🕹️", "Buttons", "D-pad + A B X Y"], stick: ["🫧", "Stick", "drag anywhere on the left"], wheel: ["🛞", "Wheel", "tilt the phone to steer"], sling: ["🏹", "Slingshot", "drag back, let go to fire"], wand: ["🪄", "Magic wand", "point and flick"] };
  $("btnLayout").onclick = function () {
    var box = $("choices"); box.innerHTML = "<p>Choose your controller</p>";
    allowed.forEach(function (l) {
      var b = document.createElement("button"); var n = NAMES[l] || [l, l, ""];
      b.innerHTML = n[0] + " " + n[1] + "<small>" + n[2] + "</small>"; if (l === layout) b.className = "on";
      b.onclick = function () { box.classList.add("hidden"); layout = l; localStorage.setItem("play:pick:" + allowed.join(","), l); build(); };
      box.appendChild(b);
    });
    var c = document.createElement("button"); c.className = "cancel"; c.textContent = "Close"; c.onclick = function () { box.classList.add("hidden"); }; box.appendChild(c);
    box.classList.remove("hidden");
  };
  $("btnMenu").onclick = function () { event("menu", {}); };
  $("btnLeave").onclick = leave;
  $("btnMotion").onclick = askMotion;
  $("btnCenter").onclick = function () { neutral = null; yaw0 = null; };

  function build() {
    cleanup.forEach(function (f) { f(); }); cleanup = [];
    rotated = layout !== "wand" && document.documentElement.clientHeight > document.documentElement.clientWidth && !$("pad").classList.contains("hidden");
    document.body.classList.toggle("rot", rotated);
    document.body.classList.toggle("ccw", set.turn === "ccw");
    // A fresh element drops every touch listener of the previous layout.
    var fresh = area.cloneNode(false); area.parentNode.replaceChild(fresh, area); area = fresh;
    state.b = {}; state.x = state.y = 0; state.aim = null;
    var gyro = layout === "wheel" || layout === "wand";
    $("btnCenter").classList.toggle("hidden", !gyro);
    $("btnMotion").classList.toggle("hidden", !(gyro && needsMotionPermission && !motionOk));
    if (gyro) startMotion();
    ({ classic: classic, stick: stick, wheel: wheel, sling: sling, wand: wand })[layout]();
    applyCustom();
    if (editing) area.classList.add("editing");
    checkRotate(); flush(true);
    send({ t: "using", l: layout });
  }
  function checkRotate() {
    // Portrait (or the iPhone's rotation lock on): draw the pad sideways instead of asking to turn.
    $("rotate").classList.add("hidden");
  }
  window.addEventListener("resize", function () { if (screenId) { build(); } });

  function el(cls, css, html) { var d = document.createElement("div"); d.className = cls; Object.assign(d.style, css); if (html) d.innerHTML = html; area.appendChild(d); return d; }
  function W() { return area.clientWidth; } function H() { return area.clientHeight; }
  // All touch maths happens in the pad area's own coordinates, so the pad also works drawn sideways
  // (iPhone in portrait: the whole pad is turned 90°, see .rot in pad.css).
  var rotated = false;
  function P(x, y) {
    // Layout-viewport size (not innerWidth: that shrinks when iOS zooms in).
    var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    if (rotated && set.turn === "ccw") return { x: (vh - y) - area.offsetLeft, y: x - area.offsetTop };
    if (rotated) return { x: y - area.offsetLeft, y: (vw - x) - area.offsetTop };
    var r = area.getBoundingClientRect(); return { x: x - r.left, y: y - r.top };
  }
  function box(d) { var l = 0, t = 0, e = d; while (e && e !== area) { l += e.offsetLeft; t += e.offsetTop; e = e.offsetParent; } return { left: l, top: t, width: d.offsetWidth, height: d.offsetHeight, right: l + d.offsetWidth, bottom: t + d.offsetHeight }; }
  function inBox(d, x, y, pad) { var q = box(d), p = P(x, y); pad = pad || 0; return p.x >= q.left - pad && p.x <= q.right + pad && p.y >= q.top - pad && p.y <= q.bottom + pad; }

  // Buttons that react to multi-touch, including sliding a finger onto them.
  var touches = {}; // touch id -> key
  function hitButtons(list) {
    var onMove = function (e) {
      e.preventDefault();
      var held = {};
      for (var i = 0; i < e.touches.length; i++) {
        var t = e.touches[i];
        list.forEach(function (b) { if (b.hit(t.clientX, t.clientY, t.identifier)) held[b.key] = 1; });
      }
      list.forEach(function (b) { var on = !!held[b.key]; if (b.on !== on) { b.on = on; b.el.classList.toggle("down", on); if (b.set) b.set(on); else press(b.key, on); } });
    };
    ["touchstart", "touchmove", "touchend", "touchcancel"].forEach(function (n) { area.addEventListener(n, onMove, { passive: false }); });
    // Mouse (testing on a laptop)
    var md = function (e) { list.forEach(function (b) { if (b.hit(e.clientX, e.clientY)) { b.on = true; b.el.classList.add("down"); b.set ? b.set(true) : press(b.key, true); } }); };
    var mu = function () { list.forEach(function (b) { if (b.on) { b.on = false; b.el.classList.remove("down"); b.set ? b.set(false) : press(b.key, false); } }); };
    area.addEventListener("mousedown", md); window.addEventListener("mouseup", mu);
    cleanup.push(function () {
      ["touchstart", "touchmove", "touchend", "touchcancel"].forEach(function (n) { area.removeEventListener(n, onMove); });
      area.removeEventListener("mousedown", md); window.removeEventListener("mouseup", mu);
    });
  }
  function roundBtn(key, cx, cy, r, text, cls) {
    var d = el("btn " + (cls || key), { left: cx - r + "px", top: cy - r + "px", width: 2 * r + "px", height: 2 * r + "px" }, text + (labels[key] ? "<small>" + esc(labels[key]) + "</small>" : ""));
    d.dataset.k = key;
    return { key: key, el: d, hit: function (x, y) { var q = box(d), p = P(x, y), rr = q.width / 2 * 1.25; var dx = p.x - (q.left + q.width / 2), dy = p.y - (q.top + q.height / 2); return dx * dx + dy * dy < rr * rr; } };
  }
  function abxy(cx, cy, s) {
    return [roundBtn("a", cx + s, cy, s * 0.62, "A"), roundBtn("b", cx, cy + s, s * 0.62, "B"), roundBtn("x", cx, cy - s, s * 0.62, "X"), roundBtn("y", cx - s, cy, s * 0.62, "Y")];
  }
  function dpad(cx, cy, r) {
    var d = el("dpad", { left: cx - r + "px", top: cy - r + "px", width: 2 * r + "px", height: 2 * r + "px" }); d.dataset.k = "dpad";
    var arms = {};
    [["up", "33%", "0"], ["down", "33%", "66%"], ["left", "0", "33%"], ["right", "66%", "33%"]].forEach(function (a) { var i = document.createElement("i"); i.style.left = a[1]; i.style.top = a[2]; d.appendChild(i); arms[a[0]] = i; });
    var cur = {};
    return {
      key: "dpad", el: d,
      hit: function (x, y) {
        var q = box(d), p = P(x, y), rr = q.width / 2; var dx = p.x - (q.left + q.width / 2), dy = p.y - (q.top + q.height / 2);
        if (dx * dx + dy * dy > rr * rr * 1.7 || dx * dx + dy * dy < 64) return false;
        var ang = Math.atan2(dy, dx) * 180 / Math.PI;
        cur.right = cur.right || (ang > -67.5 && ang < 67.5); cur.down = cur.down || (ang > 22.5 && ang < 157.5);
        cur.left = cur.left || (ang > 112.5 || ang < -112.5); cur.up = cur.up || (ang < -22.5 && ang > -157.5);
        return true;
      },
      set: function () {
        ["up", "down", "left", "right"].forEach(function (k) { var on = !!cur[k]; press(k, on); arms[k].classList.toggle("on", on); });
        state.x = (cur.right ? 1 : 0) - (cur.left ? 1 : 0); state.y = (cur.down ? 1 : 0) - (cur.up ? 1 : 0); flush(); cur = {};
      },
    };
  }

  function classic() {
    var w = W(), h = H(), s = Math.min(h * 0.2, w * 0.1);
    var dp = dpad(w * 0.2, h * 0.55, Math.min(h * 0.36, w * 0.17));
    // The dpad needs "set" on every touch change, not only on/off: wrap it.
    var list = abxy(w * 0.8, h * 0.55, s).concat([roundBtn("start", labels.select ? w * 0.56 : w * 0.5, h * 0.82, 26, "▶", "y")]);
    if (labels.select) list.push(roundBtn("select", w * 0.44, h * 0.82, 22, "◂◂", "b"));
    var dpadWrap = { key: "dpad", el: dp.el, on: false, hit: dp.hit, set: dp.set };
    hitButtonsWithDpad(list, dpadWrap);
  }
  // Dpad recomputes its arms on every touch event.
  function hitButtonsWithDpad(list, dp) {
    var all = list.concat([{ key: "_dp", el: dp.el, hit: function () { return false; } }]);
    hitButtons(all);
    var handler = function (e) {
      if (e.touches) for (var i = 0; i < e.touches.length; i++) dp.hit(e.touches[i].clientX, e.touches[i].clientY);
      else if (e.buttons) dp.hit(e.clientX, e.clientY);
      dp.set();
    };
    ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup"].forEach(function (n) { area.addEventListener(n, handler, { passive: false }); });
    cleanup.push(function () { ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup"].forEach(function (n) { area.removeEventListener(n, handler); }); });
  }

  // Bubble stick: touch anywhere on the left half, a bubble follows the thumb.
  function stickZone(x, y, w, h, onMove) {
    var z = el("zone", { left: x + "px", top: y + "px", width: w + "px", height: h + "px" }, "drag here");
    var bub = null, id = null, ox = 0, oy = 0, R = 60;
    var start = function (cx, cy, tid) { var p = P(cx, cy); ox = p.x; oy = p.y; id = tid; bub = el("bubble", { left: ox + "px", top: oy + "px" }, "<b></b>"); };
    var move = function (cx, cy) {
      if (!bub) return; var p = P(cx, cy);
      var dx = p.x - ox, dy = p.y - oy, d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      bub.firstChild.style.transform = "translate(" + dx + "px," + dy + "px)";
      onMove(dx / R, dy / R);
    };
    var end = function () { if (bub) bub.remove(); bub = null; id = null; onMove(0, 0); };
    z.addEventListener("touchstart", function (e) { e.preventDefault(); var t = e.changedTouches[0]; start(t.clientX, t.clientY, t.identifier); }, { passive: false });
    area.addEventListener("touchmove", function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === id) move(e.changedTouches[i].clientX, e.changedTouches[i].clientY); }, { passive: false });
    area.addEventListener("touchend", function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === id) end(); });
    z.addEventListener("mousedown", function (e) { start(e.clientX, e.clientY, "m"); var mm = function (ev) { move(ev.clientX, ev.clientY); }; var mu = function () { end(); window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); }; window.addEventListener("mousemove", mm); window.addEventListener("mouseup", mu); });
    return z;
  }
  function stick() {
    var w = W(), h = H(), s = Math.min(h * 0.22, w * 0.11);
    stickZone(8, 8, w * 0.55, h - 16, function (x, y) {
      state.x = x; state.y = y;
      press("left", x < -0.45); press("right", x > 0.45); press("up", y < -0.45); press("down", y > 0.45);
      flush();
    });
    hitButtons([roundBtn("a", w * 0.86, h * 0.45, s, "A"), roundBtn("b", w * 0.7, h * 0.7, s * 0.8, "B")]);
  }

  // Steering wheel: tilt like a wheel; pedals left (brake) and right (gas).
  var neutral = null, yaw0 = null, wheelEl = null;
  function wheel() {
    var w = W(), h = H();
    var r = Math.min(h * 0.38, w * 0.2);
    wheelEl = el("wheel", { left: w / 2 - r + "px", top: h / 2 - r + "px", width: 2 * r + "px", height: 2 * r + "px" });
    el("big-label", { top: h / 2 + r + 6 + "px" }, motionOk || !needsMotionPermission ? "tilt to steer · ⟲ re-centers" : "tap “Allow motion”");
    var brake = { key: "b", el: el("pedal brake", { left: "10px", top: "10px", width: w * 0.24 + "px", height: h - 20 + "px" }, "BRAKE") };
    var gas = { key: "a", el: el("pedal gas", { right: "10px", top: "10px", width: w * 0.24 + "px", height: h - 20 + "px" }, "GAS") };
    [brake, gas].forEach(function (p) { p.el.dataset.k = p.key; p.hit = function (x, y) { return inBox(p.el, x, y); }; });
    var extra = roundBtn("x", w / 2, h * 0.82, 24, "★");
    if (set.autogas) {
      // Auto gas: always driving; the brake pedal lifts the gas while held.
      gas.el.innerHTML = "AUTO<br>GAS"; gas.set = function () { press("a", !state.b.b); };
      brake.set = function (on) { press("b", on); press("a", !on); };
      setTimeout(function () { press("a", true); }, 0);
    }
    hitButtons([brake, gas, extra]);
  }

  // Slingshot: drag back from where you touch; release to fire. Move buttons on the left.
  function sling() {
    var w = W(), h = H();
    var mv = [roundBtn("left", 50, h - 60, 36, "◀", "x"), roundBtn("right", 136, h - 60, 36, "▶", "x"), roundBtn("y", 93, h - 150, 30, "⤒", "y"), roundBtn("x", 93, 60, 26, "🔁", "b")];
    hitButtons(mv);
    var z = el("zone", { left: "200px", top: "8px", right: "8px", height: h - 16 + "px" }, "drag back to aim · let go to fire");
    var line = null, txt = null, ax = 0, ay = 0, active = false;
    var MAX = Math.min(170, h * 0.6);
    var down = function (x, y) { var p0 = P(x, y); ax = p0.x; ay = p0.y; active = true; line = el("sling-line", { left: ax + "px", top: ay - 3 + "px", width: "0" }); txt = el("aimtxt", { left: ax + 12 + "px", top: ay - 30 + "px" }); };
    var move = function (x, y) {
      if (!active) return; var p1 = P(x, y);
      var dx = ax - p1.x, dy = ay - p1.y; // shot goes opposite to the drag
      var len = Math.min(MAX, Math.hypot(dx, dy)); var ang = Math.atan2(-dy, dx);
      line.style.width = len + "px"; line.style.transform = "rotate(" + (-ang) + "rad)";
      var p = len / MAX; state.aim = { a: round(ang), p: round(p) };
      txt.textContent = Math.round(ang * 180 / Math.PI) + "° · " + Math.round(p * 100) + "%";
      flush();
    };
    var up = function () {
      if (!active) return; active = false;
      if (state.aim && state.aim.p > 0.08) event("fire", { a: state.aim.a, p: state.aim.p });
      state.aim = null; flush(); if (line) line.remove(); if (txt) txt.remove();
    };
    var tid = null;
    z.addEventListener("touchstart", function (e) { e.preventDefault(); var t = e.changedTouches[0]; tid = t.identifier; down(t.clientX, t.clientY); }, { passive: false });
    area.addEventListener("touchmove", function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === tid) move(e.changedTouches[i].clientX, e.changedTouches[i].clientY); }, { passive: false });
    area.addEventListener("touchend", function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === tid) up(); });
    z.addEventListener("mousedown", function (e) { down(e.clientX, e.clientY); var mm = function (ev) { move(ev.clientX, ev.clientY); }; var mu = function () { up(); window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); }; window.addEventListener("mousemove", mm); window.addEventListener("mouseup", mu); });
  }

  // Magic wand: point the phone at the screen (top edge forward), flick or tap to cast.
  var dot = null;
  function wand() {
    var w = W(), h = H();
    el("big-label", { top: "12px" }, "hold like a remote, point at the screen · flick to cast");
    var cast = { key: "a", el: el("pedal gas", { left: "12px", width: w - 24 + "px", top: h - 12 - Math.min(140, h * 0.35) + "px", height: Math.min(140, h * 0.35) + "px" }, "✨ CAST") }; cast.el.dataset.k = "a";
    cast.hit = function (x, y) { return inBox(cast.el, x, y); };
    cast.set = function (on) { press("a", on); if (on) event("cast", { px: state.px, py: state.py }); };
    hitButtons([cast, roundBtn("b", w - 50, 70, 26, "B")]);
    dot = el("dot", { left: w / 2 + "px", top: h * 0.4 + "px" });
    // Without a gyro (laptop), drag on the pad moves the pointer.
    area.addEventListener("mousemove", function (e) { if (motionOk) return; var p = P(e.clientX, e.clientY); state.px = p.x / W(); state.py = p.y / H(); flush(); });
  }

  // ---------- motion ----------
  var motionStarted = false;
  function askMotion() {
    var p1 = DeviceOrientationEvent.requestPermission();
    var p2 = typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission ? DeviceMotionEvent.requestPermission() : Promise.resolve("granted");
    Promise.all([p1, p2]).then(function (r) { if (r[0] === "granted") { motionOk = true; build(); } else setStatus("motion not allowed — use the buttons"); }).catch(function () { setStatus("motion blocked"); });
  }
  function screenAngle() { return (screen.orientation && screen.orientation.angle) || window.orientation || 0; }
  function startMotion() {
    if (motionStarted) return; motionStarted = true;
    window.addEventListener("devicemotion", function (e) {
      var g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
      motionOk = true;
      if (layout === "wheel") {
        // Gravity in screen coordinates; the wheel angle is its direction relative to the neutral hold.
        var a = screenAngle() * Math.PI / 180;
        var sx = g.x * Math.cos(a) + g.y * Math.sin(a), sy = -g.x * Math.sin(a) + g.y * Math.cos(a);
        var ang = Math.atan2(sx, sy);
        if (neutral == null) neutral = ang;
        var d = ang - neutral; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        var raw = -d / (set.steer * Math.PI / 180);
        if (Math.abs(raw) < 0.04) raw = 0;
        raw = Math.max(-1, Math.min(1, raw));
        state.tilt = state.tilt + (raw - state.tilt) * (1 - set.smooth);
        if (wheelEl) wheelEl.style.transform = "rotate(" + state.tilt * 45 + "deg)";
        flush();
      }
      var acc = e.acceleration;
      if (layout === "wand" && acc && acc.x != null) {
        var m = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
        var now = Date.now();
        if (m > 16 && now - lastFlick > 450) { lastFlick = now; event("cast", { px: state.px, py: state.py }); }
      }
    });
    window.addEventListener("deviceorientation", function (e) {
      if (layout !== "wand" || e.alpha == null) return;
      motionOk = true;
      // alpha (gyro-based, relative) is smoother than the compass heading.
      var yaw = e.alpha;
      if (yaw0 == null) { yaw0 = yaw; pitch0 = e.beta; }
      var dy = yaw - yaw0; while (dy > 180) dy -= 360; while (dy < -180) dy += 360;
      var rx = Math.max(0, Math.min(1, 0.5 - dy / set.wandRange));
      var ry = Math.max(0, Math.min(1, 0.5 - (e.beta - pitch0) / (set.wandRange * 0.7)));
      var k = 1 - set.smooth;
      state.px += (rx - state.px) * k; state.py += (ry - state.py) * k;
      if (dot) { dot.style.left = state.px * W() + "px"; dot.style.top = state.py * H() + "px"; }
      flush();
    });
  }
  var lastFlick = 0, pitch0 = 0;

  // ---------- choices (story games) ----------
  function showChoices(text, choices) {
    var box = $("choices");
    if (!choices.length) { box.classList.add("hidden"); return; }
    box.innerHTML = text ? "<p>" + esc(text) + "</p>" : "";
    choices.forEach(function (c, i) {
      var b = document.createElement("button"); b.textContent = c;
      b.onclick = function () { event("choice", { i: i }); box.classList.add("hidden"); };
      box.appendChild(b);
    });
    box.classList.remove("hidden"); vibrate(30);
  }

  // Keep the screen on while playing (where supported).
  var wake = null;
  function keepAwake() { if (navigator.wakeLock && !wake) navigator.wakeLock.request("screen").then(function (w) { wake = w; w.addEventListener("release", function () { wake = null; }); }).catch(function () { /* ignore */ }); }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && screenId) keepAwake(); });
  document.addEventListener("touchend", keepAwake, { once: true });

  // ---------- your own button layout ----------
  // Saved per controller layout on this phone: { key: { x, y (centre, 0..1), s (size) } }.
  var editing = false, selected = null, drag = null;
  function custom() { try { return JSON.parse(localStorage.getItem("play:lay:" + layout) || "{}"); } catch (e) { return {}; } }
  function saveCustom(c) { localStorage.setItem("play:lay:" + layout, JSON.stringify(c)); }
  function applyCustom() {
    var w = W(), h = H(), c = custom();
    Array.prototype.forEach.call(area.children, function (d) {
      var bw = d.offsetWidth, bh = d.offsetHeight; if (!bw) return;
      var cx = (d.offsetLeft + bw / 2) / w, cy = (d.offsetTop + bh / 2) / h, k = d.dataset.k, sv = k && c[k];
      if (set.lefty) cx = 1 - cx;
      var sc = k ? set.size * (sv && sv.s ? sv.s : 1) : 1;
      if (sv) { cx = sv.x; cy = sv.y; }
      if (k) { d.dataset.bw = bw; d.dataset.bh = bh; d.dataset.s = sc; }
      if (!set.lefty && !sv && sc === 1) return;
      place(d, cx * w, cy * h, bw * sc, bh * sc);
    });
  }
  function place(d, cx, cy, w, h) {
    d.style.right = "auto"; d.style.bottom = "auto";
    d.style.width = w + "px"; d.style.height = h + "px"; d.style.left = cx - w / 2 + "px"; d.style.top = cy - h / 2 + "px";
    if (d.classList.contains("btn")) d.style.fontSize = Math.round(26 * w / (+d.dataset.bw || w)) + "px";
  }
  function editables() { return Array.prototype.slice.call(area.querySelectorAll("[data-k]")); }
  function at(x, y) {
    var hit = null; editables().forEach(function (d) { if (inBox(d, x, y, 8)) hit = d; });
    return hit;
  }
  function select(d) { editables().forEach(function (e) { e.classList.toggle("sel", e === d); }); selected = d; $("editMsg").textContent = d ? "Drag it · − / + size" : "Drag a button · tap to pick"; }
  function storeEl(d) {
    var c = custom(), w = W(), h = H(), base = +d.dataset.bw || d.offsetWidth;
    c[d.dataset.k] = { x: Math.round((d.offsetLeft + d.offsetWidth / 2) / w * 1000) / 1000, y: Math.round((d.offsetTop + d.offsetHeight / 2) / h * 1000) / 1000, s: Math.round(d.offsetWidth / base / set.size * 100) / 100 };
    saveCustom(c);
  }
  function startEdit() {
    state.b = {}; flush(true); editing = true; build();
    $("editbar").classList.remove("hidden"); select(null);
  }
  function endEdit() { editing = false; selected = null; $("editbar").classList.add("hidden"); area.classList.remove("editing"); build(); }
  function resize(f) {
    if (!selected) return;
    var d = selected, base = +d.dataset.bw || d.offsetWidth, bh = +d.dataset.bh || d.offsetHeight;
    var s = Math.max(0.6, Math.min(2.2, d.offsetWidth / base * f));
    place(d, d.offsetLeft + d.offsetWidth / 2, d.offsetTop + d.offsetHeight / 2, base * s, bh * s); storeEl(d);
  }
  $("btnEdit").onclick = function () { if (editing) endEdit(); else startEdit(); };
  $("edDone").onclick = endEdit;
  $("edReset").onclick = function () { localStorage.removeItem("play:lay:" + layout); build(); select(null); };
  $("edBigger").onclick = function () { resize(1.15); };
  $("edSmaller").onclick = function () { resize(1 / 1.15); };
  // The pad area is replaced on every build, so listen on #pad and check the target.
  $("pad").addEventListener("pointerdown", function (e) {
    if (!editing || !area.contains(e.target) && e.target !== area) return;
    var d = at(e.clientX, e.clientY); select(d); if (!d) return;
    var p = P(e.clientX, e.clientY); drag = { d: d, ox: p.x - d.offsetLeft, oy: p.y - d.offsetTop }; e.preventDefault();
  });
  window.addEventListener("pointermove", function (e) {
    if (!drag) return; var d = drag.d, p = P(e.clientX, e.clientY);
    var x = Math.max(-d.offsetWidth / 3, Math.min(W() - d.offsetWidth * 2 / 3, p.x - drag.ox)), y = Math.max(-d.offsetHeight / 3, Math.min(H() - d.offsetHeight * 2 / 3, p.y - drag.oy));
    d.style.left = x + "px"; d.style.top = y + "px"; d.style.right = "auto"; d.style.bottom = "auto";
  });
  window.addEventListener("pointerup", function () { if (drag) { storeEl(drag.d); drag = null; } });

  // ---------- settings ----------
  var ROWS = [
    ["turn", "Sideways pad", "upright phone (rotation lock on): which way to hold", [["cw", "↺ top to the left"], ["ccw", "↻ top to the right"]]],
    ["lefty", "Left-handed", "mirror the controls", [[false, "Off"], [true, "On"]]],
    ["size", "Button size", "", [[0.85, "S"], [1, "M"], [1.2, "L"], [1.4, "XL"]]],
    ["steer", "Steering", "tilt needed for a full turn", [[25, "Sharp"], [45, "Normal"], [65, "Gentle"]]],
    ["autogas", "Auto gas", "racing: always driving, brake to slow", [[false, "Off"], [true, "On"]]],
    ["wandRange", "Wand speed", "how far you turn to cross the screen", [[75, "Slow"], [50, "Normal"], [30, "Fast"]]],
    ["smooth", "Smoothing", "calmer tilt and pointer", [[0, "Off"], [0.35, "Some"], [0.6, "Lots"]]],
    ["buzz", "Vibration", "", [[false, "Off"], [true, "On"]]],
  ];
  function openSettings() {
    var box = $("settings"); box.innerHTML = "<h1>⚙ Controls</h1>";
    ROWS.forEach(function (r) {
      var row = document.createElement("div"); row.className = "row";
      row.innerHTML = "<span>" + r[1] + (r[2] ? "<small>" + r[2] + "</small>" : "") + "</span>";
      var opts = document.createElement("div"); opts.className = "opts";
      r[3].forEach(function (o) {
        var b = document.createElement("button"); b.textContent = o[1]; if (set[r[0]] === o[0]) b.className = "on";
        b.onclick = function () { set[r[0]] = o[0]; saveSet(); openSettings(); if (r[0] === "buzz" && o[0]) vibrate(30); };
        opts.appendChild(b);
      });
      row.appendChild(opts); box.appendChild(row);
    });
    var hint = document.createElement("p"); hint.className = "muted small";
    hint.innerHTML = "Screen keeps turning? Swipe down Control Center and turn on 🔒 Portrait Orientation Lock: the pad then stays sideways, held either way (set above).<br>Tilt drifts? Hold the phone how you like and tap ⟲. Wand: point at the middle of the screen, then ⟲.<br>✎ moves and resizes buttons for each controller.";
    box.appendChild(hint);
    var close = document.createElement("button"); close.className = "close"; close.textContent = "Done";
    close.onclick = function () { box.classList.add("hidden"); build(); };
    box.appendChild(close); box.classList.remove("hidden");
  }
  $("btnSet").onclick = openSettings;

  // ---------- no zoom (iOS ignores user-scalable=no) ----------
  ["gesturestart", "gesturechange", "gestureend"].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
  document.addEventListener("touchmove", function (e) { if (e.scale !== undefined && e.scale !== 1) e.preventDefault(); }, { passive: false });
  var lastTouchEnd = 0;
  document.addEventListener("touchend", function (e) {
    var now = Date.now();
    if (now - lastTouchEnd < 350 && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) e.preventDefault(); // no double-tap zoom
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener("dblclick", function (e) { e.preventDefault(); }, { passive: false });

  // If iOS zoomed anyway (accessibility can override), snap back to 1× on the next turn/resize.
  function unzoom() { var m = document.querySelector('meta[name="viewport"]'); if (!m) return; var c = m.content; m.content = c.replace("maximum-scale=1", "maximum-scale=1.0"); setTimeout(function () { m.content = c; }, 30); }
  addEventListener("orientationchange", unzoom);
  if (window.visualViewport) visualViewport.addEventListener("resize", function () { if (visualViewport.scale > 1.01) unzoom(); });

  // ---------- QR join (also with no internet) ----------
  var scanning = null;
  $("btnScan").onclick = startScan;
  $("btnScanStop").onclick = stopScan;
  function startScan() {
    if (!me.name) { $("name").focus(); $("name").placeholder = "Type your name first"; return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("scanMsg").textContent = "No camera here"; return; }
    $("scanBox").classList.remove("hidden"); $("btnScan").classList.add("hidden");
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(function (stream) {
      var v = $("cam"); v.srcObject = stream; v.play();
      // While the camera runs, the browser shows our real Wi-Fi address: keep it as a fallback route.
      PlayNet.ownIps().then(function (ips) { ownIps = ips; });
      var c = document.createElement("canvas"), cx = c.getContext("2d", { willReadFrequently: true });
      scanning = { stream: stream, timer: setInterval(function () {
        if (!v.videoWidth || !window.jsQR) return;
        var w = Math.min(640, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth);
        c.width = w; c.height = h; cx.drawImage(v, 0, 0, w, h);
        var code = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
        if (code && code.data) { var j = PlayNet.parseJoin(code.data); if (j) { vibrate(40); stopScan(); joinFrom(j); } else $("scanMsg").textContent = "That QR is not a Play screen"; }
      }, 200) };
    }).catch(function () { $("scanMsg").textContent = "Camera not allowed — allow it in Settings"; });
  }
  function stopScan() {
    if (scanning) { clearInterval(scanning.timer); scanning.stream.getTracks().forEach(function (t) { t.stop(); }); scanning = null; }
    $("scanBox").classList.add("hidden"); $("btnScan").classList.remove("hidden");
  }
  var ownIps = [];
  /** j = { screen, name, fp, entries }: our own entry means we can connect with no server at all. */
  function joinFrom(j) {
    if (!me.name) { pendingJoin = j; $("name").focus(); $("name").placeholder = "Type your name, then tap Scan"; return; }
    var mine = (j.entries || []).filter(function (e) { return e.i === me.id; })[0];
    if (mine && j.fp) {
      screenId = j.screen; localStorage.setItem("play:lastScreen", j.screen);
      showPad("linking (no internet)…");
      PlayNet.cert().then(function (cert) {
        var l = PlayNet.joinFromQr(mine, j.fp, cert, ownIps);
        useLink(l, false);
        // If the direct way does not answer in 6 s and we're online, use the normal way.
        setTimeout(function () { if (link === l && !(channel && channel.readyState === "open")) { if (lobby.online) connect(j.screen); else setStatus("no link — same Wi-Fi as the screen?"); } }, 6000);
      });
    } else if (lobby.online || navigator.onLine) connect(j.screen);
    else { $("scanMsg").textContent = "First join this screen once with internet; then it works offline."; $("scanBox").classList.remove("hidden"); }
  }
  var pendingJoin = null;
  $("name").addEventListener("change", function () { if (pendingJoin && me.name) { var j = pendingJoin; pendingJoin = null; joinFrom(j); } });
  function showPad(status) {
    $("setup").classList.add("hidden"); $("pad").classList.remove("hidden");
    $("who").textContent = me.name; setStatus(status); build();
  }
  // Opened from the phone camera (the QR is a link): join straight away.
  (function () {
    var j = PlayNet.parseJoin(location.href);
    if (!j) return;
    history.replaceState(null, "", location.pathname);
    setTimeout(function () { joinFrom(j); }, 50);
  })();

  window.PlayPad = { get settings() { return set; }, get editing() { return editing; }, get state() { return state; }, get layout() { return layout; }, get open() { return !!(channel && channel.readyState === "open"); } };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () { /* ignore */ });
})();
