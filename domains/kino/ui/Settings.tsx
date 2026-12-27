"use client";
import { useState } from "react";
import { parseAddon } from "../domain/addon";
import type { Prefs, Title } from "../domain/types";
import { checkAddon, pullNew } from "./addon";
import { autoLangs, setAutoLangs } from "./cache";
import { call, type State } from "./client";
import { langName, qualityName } from "./format";

export function Settings({ state, reload, setPrefs, unban }: { state: State; unban: (t: Title) => void; reload: () => Promise<void>; setPrefs: (p: Prefs) => void }) {
  const [address, setAddress] = useState("");
  const [open, setOpen] = useState(!state.addon);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { prefs, stats } = state;
  const [auto, setAuto] = useState(autoLangs);

  const run = async (f: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await f() });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  };
  const save = (p: Prefs) => {
    setPrefs(p);
    void run(async () => (await call("prefs", p), "Saved."));
  };
  const refresh = () =>
    run(async () => {
      if (!state.addon) return "Connect filmai.in first.";
      const n = await pullNew(state.addon, (x) => setMsg({ ok: true, text: `${x} new titles so far…` }));
      await reload();
      return n ? `${n.toLocaleString("en")} new titles added.` : "No new titles since last time.";
    });

  return (
    <main className="k-settings">
      <h1>Settings</h1>
      {msg && <p className={msg.ok ? "k-ok" : "k-error"} role="status">{msg.text}</p>}
      <section>
        <h2>filmai.in</h2>
        <p>{state.addon ? "Connected." : "Not connected yet. You can search and bookmark, but not play."}</p>
        {!open && <button className="k-btn" onClick={() => setOpen(true)}>Change address</button>}
        {open && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const addon = parseAddon(address);
                if (!addon) throw new Error("That is not a Stremio add-on address. It starts with https://filmai.in/stremio/ and ends with /manifest.json.");
                await checkAddon(addon);
                await call("setup", { addon: `${addon}/manifest.json` });
                setAddress("");
                setOpen(false);
                await reload();
                return "Connected.";
              });
            }}
          >
            <label>
              Stremio add-on address
              <input className="k-input" type="password" required value={address} onChange={(e) => setAddress(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="https://filmai.in/stremio/…/manifest.json" />
            </label>
            <p className="k-hint">
              Copy it on <a href="https://filmai.in/apps#stremioBlock" target="_blank" rel="noreferrer">filmai.in/apps</a>: Stremio, then Nuvio, then “kopijuoti adresą”. It is stored encrypted and works like a password.
            </p>
            <button className="k-btn" disabled={busy}>{busy ? "Checking…" : "Connect"}</button>
          </form>
        )}
      </section>
      <section>
        <h2>Play first</h2>
        <p>Used until you choose a version in a film or series.</p>
        <label>
          Language
          <select value={prefs.langs[0]} onChange={(e) => save({ ...prefs, langs: [e.target.value, ...prefs.langs.filter((l) => l !== e.target.value)] })}>
            {prefs.langs.map((l) => (
              <option key={l} value={l}>{langName(l)}</option>
            ))}
          </select>
        </label>
        <label>
          Quality
          <select value={prefs.quality} onChange={(e) => save({ ...prefs, quality: e.target.value })}>
            {["sd", "hd", "fhd"].map((q) => (
              <option key={q} value={q}>{qualityName(q)}</option>
            ))}
          </select>
        </label>
      </section>
      <section>
        <h2>Review cards</h2>
        <label className="k-check">
          <input type="checkbox" checked={auto} onChange={(e) => (setAutoLangs(e.target.checked), setAuto(e.target.checked))} />
          Show languages by themselves
        </label>
        <p className="k-hint">Each film is one extra call to filmai.in, then remembered on this phone for 12 hours. Off: tap “Show languages” on a card.</p>
      </section>
      {state.banned.length > 0 && (
        <section>
          <h2>
            Banned <span>{state.banned.length}</span>
          </h2>
          <p>Claude never suggests these again.</p>
          <ul className="k-wishes">
            {state.banned.map((id) => {
              const t = state.titles.find((x) => x.id === id);
              return (
                t && (
                  <li key={id}>
                    <a href={`#/t/${id}`}>
                      {t.name} {t.year ? `(${t.year})` : ""}
                    </a>
                    <button onClick={() => unban(t)}>Allow again</button>
                  </li>
                )
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <h2>Index</h2>
        <p>
          {stats.movies.toLocaleString("en")} films and {stats.series.toLocaleString("en")} series
          {stats.refreshedAt ? `. Last checked for new ones ${new Date(stats.refreshedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}.
        </p>
        <p>Kino also does this by itself once a day when you open it.</p>
        <button className="k-btn" disabled={busy || !state.addon} onClick={() => void refresh()}>Get new titles</button>
      </section>
    </main>
  );
}
