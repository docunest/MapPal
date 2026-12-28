// Phone controller: on-screen layouts + gyro, sent to the screen over a direct WebRTC data channel.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var me = { id: PlayNet.uid(), name: PlayNet.name(""), kind: PlayNet.guessKind(), role: "pad", room: null, power: "mid", info: {} };
  var lobby, mail, link = null, channel = null, screenId = null, player = null;
  var LAYOUTS = ["classic", "stick", "wheel", "sling", "wand"];
  var layout = "classic", allowed = LAYOUTS.slice(), labels = {};
  var state = { b: {}, x: 0, y: 0, tilt: 0, px: 0.5, py: 0.5, aim: null };
  var lastSent = "", motionOk = false, needsMotionPermission = typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
  var vibrate = function (ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* iPhone: no vibration API */ } };

  // ---------- setup screen ----------
  $("name").value = me.name;
  $("name").addEventListener("input", function () { me.name = $("name").value.trim(); localStorage.setItem("play:name", me.name); });
  $("ver").textContent = "Pad v1 · " + me.kind;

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
    link = PlayNet.answer(mail, from, data);
    link.channel.then(function (ch) {
      channel = ch;
      ch.onopen = onOpen; if (ch.readyState === "open") onOpen();
      ch.onmessage = function (e) { onMessage(JSON.parse(e.data)); };
      ch.onclose = function () { setStatus("disconnected"); channel = null; setTimeout(function () { if (screenId) connect(screenId); }, 1500); };
    });
    link.pc.onconnectionstatechange = function () { setStatus(link.pc.connectionState); if (link.pc.connectionState === "failed") setStatus("could not link — same Wi-Fi?"); };
  });
  mail.on("bye", function (from) { if (from === screenId) leave(); });
  lobby.start(15000); mail.start(2500);

  function connect(id) {
    if (!me.name) { $("name").focus(); $("name").placeholder = "Type your name first"; return; }
    screenId = id; localStorage.setItem("play:lastScreen", id);
    $("setup").classList.add("hidden"); $("pad").classList.remove("hidden");
    $("who").textContent = me.name; setStatus("linking…");
    if (link && link.pc) try { link.pc.close(); } catch (e) { /* ignore */ }
    link = null; channel = null;
    mail.hurry(20000);
    mail.send(id, "hello", { name: me.name, kind: me.kind });
    lobby.me.room = null; build();
  }
  function leave() {
    if (screenId) mail.send(screenId, "bye", {});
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
      if (m.l && m.l !== layout) { layout = m.l; build(); } else build();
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
    var msg = { t: "s", b: state.b, x: round(state.x), y: round(state.y), tilt: round(state.tilt), px: round(state.px), py: round(state.py), aim: state.aim };
    var s = JSON.stringify(msg);
    if (s !== lastSent || force) { send(msg); lastSent = s; }
  }
  function round(v) { return Math.round(v * 100) / 100; }
  setInterval(function () { flush(true); }, 250);
  function press(k, on) {
    if (!!state.b[k] === on) return;
    if (on) { state.b[k] = 1; vibrate(12); send({ t: "e", k: "down", b: k }); } else delete state.b[k];
    flush();
  }
  function event(k, data) { var m = { t: "e", k: k }; for (var p in data) m[p] = data[p]; send(m); vibrate(25); }

  // ---------- layouts ----------
  var area = $("area");
  var cleanup = [];
  $("btnLayout").onclick = function () { var i = allowed.indexOf(layout); layout = allowed[(i + 1) % allowed.length]; build(); };
  $("btnMenu").onclick = function () { event("menu", {}); };
  $("btnLeave").onclick = leave;
  $("btnMotion").onclick = askMotion;
  $("btnCenter").onclick = function () { neutral = null; yaw0 = null; };

  function build() {
    cleanup.forEach(function (f) { f(); }); cleanup = [];
    // A fresh element drops every touch listener of the previous layout.
    var fresh = area.cloneNode(false); area.parentNode.replaceChild(fresh, area); area = fresh;
    state.b = {}; state.x = state.y = 0; state.aim = null;
    var gyro = layout === "wheel" || layout === "wand";
    $("btnCenter").classList.toggle("hidden", !gyro);
    $("btnMotion").classList.toggle("hidden", !(gyro && needsMotionPermission && !motionOk));
    if (gyro) startMotion();
    ({ classic: classic, stick: stick, wheel: wheel, sling: sling, wand: wand })[layout]();
    checkRotate(); flush(true);
    send({ t: "using", l: layout });
  }
  function checkRotate() {
    var portrait = innerHeight > innerWidth;
    $("rotate").classList.toggle("hidden", layout === "wand" || !portrait);
    $("rotate").textContent = "↻ Turn the phone sideways";
  }
  window.addEventListener("resize", function () { if (screenId) { build(); } });

  function el(cls, css, html) { var d = document.createElement("div"); d.className = cls; Object.assign(d.style, css); if (html) d.innerHTML = html; area.appendChild(d); return d; }
  function W() { return area.clientWidth; } function H() { return area.clientHeight; }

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
    var rect = function () { return d.getBoundingClientRect(); };
    return { key: key, el: d, hit: function (x, y) { var q = rect(); var dx = x - (q.left + q.width / 2), dy = y - (q.top + q.height / 2); return dx * dx + dy * dy < (r * 1.25) * (r * 1.25); } };
  }
  function abxy(cx, cy, s) {
    return [roundBtn("a", cx + s, cy, s * 0.62, "A"), roundBtn("b", cx, cy + s, s * 0.62, "B"), roundBtn("x", cx, cy - s, s * 0.62, "X"), roundBtn("y", cx - s, cy, s * 0.62, "Y")];
  }
  function dpad(cx, cy, r) {
    var d = el("dpad", { left: cx - r + "px", top: cy - r + "px", width: 2 * r + "px", height: 2 * r + "px" });
    var arms = {};
    [["up", "33%", "0"], ["down", "33%", "66%"], ["left", "0", "33%"], ["right", "66%", "33%"]].forEach(function (a) { var i = document.createElement("i"); i.style.left = a[1]; i.style.top = a[2]; d.appendChild(i); arms[a[0]] = i; });
    var cur = {};
    return {
      key: "dpad", el: d,
      hit: function (x, y) {
        var q = d.getBoundingClientRect(); var dx = x - (q.left + q.width / 2), dy = y - (q.top + q.height / 2);
        if (dx * dx + dy * dy > r * r * 1.7 || dx * dx + dy * dy < 64) return false;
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
    var list = abxy(w * 0.8, h * 0.55, s).concat([roundBtn("start", w * 0.5, h * 0.82, 26, "▶", "y")]);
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
    var start = function (cx, cy, tid) { var q = area.getBoundingClientRect(); ox = cx - q.left; oy = cy - q.top; id = tid; bub = el("bubble", { left: ox + "px", top: oy + "px" }, "<b></b>"); };
    var move = function (cx, cy) {
      if (!bub) return; var q = area.getBoundingClientRect();
      var dx = cx - q.left - ox, dy = cy - q.top - oy, d = Math.hypot(dx, dy);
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
    [brake, gas].forEach(function (p) { p.hit = function (x, y) { var q = p.el.getBoundingClientRect(); return x >= q.left && x <= q.right && y >= q.top && y <= q.bottom; }; });
    var extra = roundBtn("x", w / 2, h * 0.82, 24, "★");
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
    var down = function (x, y) { var q = area.getBoundingClientRect(); ax = x - q.left; ay = y - q.top; active = true; line = el("sling-line", { left: ax + "px", top: ay - 3 + "px", width: "0" }); txt = el("aimtxt", { left: ax + 12 + "px", top: ay - 30 + "px" }); };
    var move = function (x, y) {
      if (!active) return; var q = area.getBoundingClientRect();
      var dx = ax - (x - q.left), dy = ay - (y - q.top); // shot goes opposite to the drag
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
    var cast = { key: "a", el: el("pedal gas", { left: "12px", right: "12px", bottom: "12px", height: Math.min(140, h * 0.35) + "px" }, "✨ CAST") };
    cast.hit = function (x, y) { var q = cast.el.getBoundingClientRect(); return x >= q.left && x <= q.right && y >= q.top && y <= q.bottom; };
    cast.set = function (on) { press("a", on); if (on) event("cast", { px: state.px, py: state.py }); };
    hitButtons([cast, roundBtn("b", w - 50, 70, 26, "B")]);
    dot = el("dot", { left: w / 2 + "px", top: h * 0.4 + "px" });
    // Without a gyro (laptop), drag on the pad moves the pointer.
    area.addEventListener("mousemove", function (e) { if (motionOk) return; var q = area.getBoundingClientRect(); state.px = (e.clientX - q.left) / q.width; state.py = (e.clientY - q.top) / q.height; flush(); });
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
        state.tilt = Math.max(-1, Math.min(1, -d / (Math.PI / 4)));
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
      var yaw = e.webkitCompassHeading != null ? -e.webkitCompassHeading : e.alpha;
      if (yaw0 == null) { yaw0 = yaw; pitch0 = e.beta; }
      var dy = yaw - yaw0; while (dy > 180) dy -= 360; while (dy < -180) dy += 360;
      state.px = Math.max(0, Math.min(1, 0.5 - dy / 50));
      state.py = Math.max(0, Math.min(1, 0.5 - (e.beta - pitch0) / 35));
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

  window.PlayPad = { get state() { return state; }, get layout() { return layout; }, get open() { return !!(channel && channel.readyState === "open"); } };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () { /* ignore */ });
})();
