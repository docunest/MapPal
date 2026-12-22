"use client";
// Plays the provider's file directly (no video passes through our server). One <video> element is
// reused for the next episode, because iPhone only lets an element the user started play on.
import { useCallback, useEffect, useRef, useState } from "react";
import { isDone, nextEpisode, pickVersion, watchKey } from "../domain/logic";
import type { Episode, Stream, Title, Watch } from "../domain/types";
import { loadStreams } from "./addon";
import { sendLast, type State } from "./client";
import { episodeCode, versionName } from "./format";

export interface PlayRequest {
  title: Title;
  episode: Episode | null;
  episodes: Episode[];
  version: Stream;
  pos: number;
}

interface Props {
  request: PlayRequest;
  addon: string;
  state: State;
  watched: (t: Title, w: Omit<Watch, "updatedAt" | "titleId">) => void;
  close: () => void;
}

export function Player({ request, addon, state, watched, close }: Props) {
  const [now, setNow] = useState(request);
  const [next, setNext] = useState<PlayRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picture, setPicture] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const saved = useRef(0);
  const started = useRef(false); // no saving before the resume jump happened
  const { prefs } = state;

  const row = useCallback(
    (done?: boolean) => {
      const v = video.current;
      if (!v || !started.current || !(v.duration > 0)) return null;
      const pos = Math.floor(v.currentTime);
      const dur = Math.floor(v.duration);
      const { title, episode, version } = now;
      return { key: watchKey(title.id, episode?.s, episode?.e), season: episode?.s ?? null, episode: episode?.e ?? null, pos, dur, done: done ?? isDone(pos, dur), lang: version.lang, voice: version.voice, quality: version.quality };
    },
    [now],
  );
  const save = useCallback(
    (done?: boolean) => {
      const r = row(done);
      if (!r) return;
      saved.current = Date.now();
      watched(now.title, r);
    },
    [row, watched, now.title],
  );

  // Get the next episode ready early: same language, voice and quality when they exist.
  useEffect(() => {
    let on = true;
    const ep = now.episode && nextEpisode(now.episodes, now.episode.s, now.episode.e);
    if (!ep) return;
    loadStreams(addon, now.title.id, ep.s, ep.e).then(
      (list) => {
        const version = pickVersion(list, prefs, now.version);
        if (on && version) setNext({ ...now, episode: ep, version, pos: 0 });
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, [now, addon, prefs]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== "hidden") return;
      const r = row();
      if (r) sendLast({ ...r, updatedAt: Date.now() });
      save();
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [row, save]);

  const goNext = () => {
    const v = video.current;
    if (!next || !v) return;
    save(true);
    started.current = false;
    setError(null);
    setNow(next);
    setNext(null);
    // Set here, inside the tap or the "ended" event, so iPhone allows it to start.
    v.src = next.version.url;
    v.play().catch(() => {});
  };

  const label = now.episode ? `${now.title.name}, ${episodeCode(now.episode.s, now.episode.e)}` : now.title.name;
  return (
    <div className="k-player" role="dialog" aria-label={label}>
      <div className="k-player-top">
        <button onClick={() => (save(), close())}>Close</button>
        <span>
          <b>{label}</b>
          <small>{[versionName(now.version), picture].filter(Boolean).join(" · ")}</small>
        </span>
      </div>
      <video
        ref={video}
        controls
        autoPlay
        playsInline
        preload="auto"
        src={now.version.url}
        onLoadedMetadata={(e) => {
          if (!started.current && now.pos > 0) e.currentTarget.currentTime = now.pos;
          started.current = true;
          setError(null);
          setPicture(`${e.currentTarget.videoWidth} × ${e.currentTarget.videoHeight}`);
        }}
        onTimeUpdate={() => Date.now() - saved.current > 15_000 && save()}
        onPause={() => save()}
        onEnded={() => (next ? goNext() : save(true))}
        onError={() => setError("filmai.in did not give this video. Your daily limit may be used up, or this version is not available. Try another version.")}
      />
      {error && <p className="k-error" role="alert">{error}</p>}
      {next?.episode && (
        <button className="k-play" onClick={goNext}>
          <b>Next: {episodeCode(next.episode.s, next.episode.e)}</b>
          <span>{versionName(next.version)}</span>
        </button>
      )}
    </div>
  );
}
