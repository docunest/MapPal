"use client";

// Live view of the camper camera with sound both ways ("talk to the dog"), and phone
// alerts for the Z1's bark alarm. WebRTC: this page makes the offer, MapPal carries it to
// the Z1 and brings its answer back (lib/camper/live.ts); the video and voices then go
// straight between this phone and the Z1. Phone alerts: Web Push (lib/camper/push.ts).
import { useCallback, useEffect, useRef, useState } from "react";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Call = (path: string, init?: RequestInit) => Promise<Any>;

const C = { card: "#13161B", line: "#232931", ink: "#EDF0F3", mute: "#98A2AD", red: "#FF6A5A", green: "#7FE0A4", blue: "#5CC8FF", amber: "#FFB547" };
const ICE: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun.cloudflare.com:3478" }];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Btn({ label, onClick, color = C.ink, on = false, disabled = false }: { label: string; onClick: () => void; color?: string; on?: boolean; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{ height: 44, padding: "0 14px", borderRadius: 12, fontSize: 15, fontWeight: 600, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1,
      border: `1px solid ${on ? color : C.line}`, background: on ? `${color}26` : "#171B21", color: on ? color : C.ink }}>{label}</button>
  );
}

function gathered(pc: RTCPeerConnection, ms: number) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); done(); } });
  });
}

function keyBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

export default function LivePanel({ call, camera, onCamera }: { call: Call; camera: string; onCamera: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const micRef = useRef<MediaStreamTrack | null>(null);
  const sessionRef = useRef<string | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "waiting" | "live" | "ended">("idle");
  const [note, setNote] = useState<string | null>(null);
  const [talking, setTalking] = useState(false);
  const [hasMic, setHasMic] = useState(false);

  const stop = useCallback((why?: string) => {
    const s = sessionRef.current;
    sessionRef.current = null;
    if (s) call(`/api/camper/live?session=${encodeURIComponent(s)}`, { method: "DELETE" }).catch(() => {});
    micRef.current?.stop(); micRef.current = null;
    setHasMic(false);
    pcRef.current?.close(); pcRef.current = null;
    if (video.current) video.current.srcObject = null;
    setTalking(false);
    setState(why ? "ended" : "idle");
    if (why) setNote(why);
  }, [call]);

  useEffect(() => {
    const leave = () => stop();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [stop]);

  async function start() {
    setNote(null); setState("starting");
    // unlock sound now, while we still have the tap (iPhone only plays sound started by a tap)
    const remote = new MediaStream();
    if (video.current) { video.current.srcObject = remote; video.current.play().catch(() => {}); }
    try {
      const pc = new RTCPeerConnection({ iceServers: ICE });
      pcRef.current = pc;
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const t = mic.getAudioTracks()[0];
        t.enabled = false; // only while "Talk" is on
        micRef.current = t;
        setHasMic(true);
        pc.addTrack(t, mic);
      } catch {
        setNote("No microphone allowed: you can watch and listen, but not talk.");
        pc.addTransceiver("audio", { direction: "recvonly" });
      }
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.ontrack = (e) => { remote.addTrack(e.track); video.current?.play().catch(() => {}); };
      pc.onconnectionstatechange = () => {
        if (pc !== pcRef.current) return;
        if (pc.connectionState === "connected") setState("live");
        if (pc.connectionState === "failed") stop("Could not connect straight to the Z1 from this network. Try Wi-Fi or mobile data instead.");
        if (pc.connectionState === "closed") stop("The camper ended the live view.");
      };
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc, 3000);
      const r = await call("/api/camper/live", { method: "POST", body: JSON.stringify({ sdp: pc.localDescription?.sdp, camera }) });
      if (r.error || !r.session) throw new Error(r.error ?? "The camper didn't take the call");
      sessionRef.current = r.session;
      setState("waiting");
      for (let i = 0; i < 45; i++) {
        await sleep(1000);
        if (pcRef.current !== pc) return;
        const a = await call(`/api/camper/live?session=${encodeURIComponent(r.session)}`);
        if (a.error) throw new Error(a.error);
        if (a.answer) { await pc.setRemoteDescription({ type: "answer", sdp: a.answer }); return; }
      }
      throw new Error("The Z1 didn't answer in 45 s (asleep, or no internet in the camper?)");
    } catch (e) {
      stop((e as Error).message);
    }
  }

  function talk(on: boolean) {
    if (micRef.current) micRef.current.enabled = on;
    setTalking(on);
  }

  const active = state === "starting" || state === "waiting" || state === "live";
  return (
    <section id="live" style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 16, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 17 }}>Live camera</div>
        <span style={{ fontSize: 13, color: state === "live" ? C.green : C.mute }}>
          {{ idle: "off", starting: "starting…", waiting: "waiting for the camper…", live: "LIVE", ended: "ended" }[state]}
        </span>
      </div>
      <video ref={video} playsInline autoPlay style={{ width: "100%", borderRadius: 12, background: "#000", display: active ? "block" : "none", aspectRatio: "4 / 3" }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {!active ? <Btn label="Watch live" color={C.green} on onClick={start} /> : <Btn label="End" color={C.red} on onClick={() => stop()} />}
        {active && <Btn label={talking ? "Stop talking" : "Talk"} color={C.amber} on={talking} disabled={!hasMic} onClick={() => talk(!talking)} />}
        <Btn label="Front" color={C.blue} on={camera === "front"} onClick={() => onCamera("front")} />
        <Btn label="Back" color={C.blue} on={camera === "back"} onClick={() => onCamera("back")} />
      </div>
      {note && <div style={{ fontSize: 14, color: state === "ended" ? C.amber : C.mute }}>{note}</div>}
      <PhoneAlerts call={call} />
    </section>
  );
}

function PhoneAlerts({ call }: { call: Call }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const iphoneBrowser = typeof navigator !== "undefined" && /iPhone|iPad/.test(navigator.userAgent) && !(navigator as Any).standalone;

  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(!!s)).catch(() => setOn(false));
  }, [supported]);

  async function enable() {
    setMsg(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") { setMsg("Notifications are blocked for this app in the phone's settings."); return; }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey, error } = await call("/api/camper/push");
      if (error) throw new Error(error);
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const r = await call("/api/camper/push", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON() }) });
      if (r.error) throw new Error(typeof r.error === "string" ? r.error : "not saved");
      setOn(true); setMsg("This phone gets an alert when the camper hears barking while armed.");
    } catch (e) { setMsg((e as Error).message); }
  }

  async function disable() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await call("/api/camper/push", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe(); }
    setOn(false); setMsg(null);
  }

  async function test() {
    const r = await call("/api/camper/push", { method: "POST", body: JSON.stringify({ test: true }) });
    setMsg(r.error ? String(r.error) : `Test sent to ${r.sent} of ${r.phones} phone(s).`);
  }

  return (
    <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 15 }}>Phone alerts {on ? "on" : "off"}</span>
        {supported && on !== null && (
          <div style={{ display: "flex", gap: 8 }}>
            {on ? <><Btn label="Test" onClick={test} /><Btn label="Turn off" onClick={disable} /></> : <Btn label="Turn on" color={C.green} on onClick={enable} />}
          </div>
        )}
      </div>
      {!supported && <div style={{ fontSize: 14, color: C.mute }}>{iphoneBrowser ? "On iPhone: Share → Add to Home Screen, open Camper from there, then turn alerts on." : "This browser can't show notifications."}</div>}
      {msg && <div style={{ fontSize: 14, color: C.mute }}>{msg}</div>}
    </div>
  );
}
