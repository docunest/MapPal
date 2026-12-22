"use client";
import { useState } from "react";
import type { Prefs } from "../domain/types";
import { call, type State } from "./client";
import { langName, qualityName } from "./format";

export function Settings({ state, reload, setPrefs }: { state: State; reload: () => Promise<void>; setPrefs: (p: Prefs) => void }) {
  const [form, setForm] = useState({ server: "https://filmai.in", username: "", password: "", addon: "" });
  const [open, setOpen] = useState(!state.addon);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { prefs, stats } = state;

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
      let next: unknown = {};
      let n = 0;
      while (next) {
        const r: { saved: number; next: unknown } = await call("index/refresh", next);
        n += r.saved;
        next = r.next;
        setMsg({ ok: true, text: `${n.toLocaleString("en")} titles read…` });
      }
      await reload();
      return `Index refreshed: ${n.toLocaleString("en")} titles.`;
    });
  const field = (k: keyof typeof form, label: string, type = "text") => (
    <label>
      {label}
      <input className="k-input" type={type} required value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete={k === "password" ? "current-password" : k === "username" ? "username" : "off"} />
    </label>
  );

  return (
    <main className="k-settings">
      <h1>Settings</h1>
      {msg && <p className={msg.ok ? "k-ok" : "k-error"} role="status">{msg.text}</p>}
      <section>
        <h2>filmai.in</h2>
        <p>{state.addon ? "Connected." : "Not connected yet. You can search and bookmark, but not play."}</p>
        {!open && <button className="k-btn" onClick={() => setOpen(true)}>Change login</button>}
        {open && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await call("setup", form);
                setForm({ ...form, password: "", addon: "" });
                setOpen(false);
                await reload();
                return "Connected.";
              });
            }}
          >
            {field("server", "Xtream server")}
            {field("username", "Xtream username")}
            {field("password", "Xtream password", "password")}
            {field("addon", "Stremio add-on address", "password")}
            <p className="k-hint">The add-on address is on filmai.in/apps under Nuvio. The login is stored encrypted on your server.</p>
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
        <h2>Index</h2>
        <p>
          {stats.movies.toLocaleString("en")} films and {stats.series.toLocaleString("en")} series
          {stats.refreshedAt ? `, refreshed ${new Date(stats.refreshedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}.
        </p>
        <button className="k-btn" disabled={busy || !state.addon} onClick={() => void refresh()}>Refresh index</button>
      </section>
    </main>
  );
}
