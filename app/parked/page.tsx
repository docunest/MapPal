"use client";

import { useEffect, useState } from "react";
import { headline, type Parked } from "@/lib/dock/parked";

type Car = { at: string; lat: number | null; lng: number | null; accuracyM: number | null; state: Partial<Parked>; updatedAt: string };
const KEY = "mappal.parked";

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${m % 60} min ago` : `${Math.floor(m / 1440)} days ago`;
}

/** The parked car on the phone: the last thing it said before it went off. Shown from memory without signal. */
export default function ParkedPage() {
  const [car, setCar] = useState<Car | null>(null);
  const [note, setNote] = useState("Loading…");
  const [now, setNow] = useState(0);

  useEffect(() => {
    const load = async () => {
      setNow(Date.now());
      try {
        const old = localStorage.getItem(KEY);
        if (old) setCar((c) => c ?? (JSON.parse(old) as Car));
      } catch {
        // private mode
      }
      try {
        const r = await fetch("/api/dock/parked", { cache: "no-store" });
        const d = (await r.json()) as { car?: Car | null; error?: string };
        if (!r.ok) return setNote(d.error ?? "The server didn't answer.");
        setNote(d.car ? "" : "Nothing yet. The car sends this when it's switched off.");
        if (d.car) {
          setCar(d.car);
          try {
            localStorage.setItem(KEY, JSON.stringify(d.car));
          } catch {
            // private mode
          }
        }
      } catch {
        setNote("No signal: this is what the phone last loaded.");
      }
    };
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  const s = car?.state ?? {}, h = headline(s);
  const rows: [string, string | null][] = [
    ["Tank", s.tankL != null ? `${Math.round(s.tankL)} l` : null],
    ["Range", s.rangeKm != null ? `about ${Math.round(s.rangeKm)} km` : null],
    ["Outside", s.outside != null ? `${s.outside.toFixed(1)}°` : null],
    ["Caravan", s.towing ? "on" : null],
  ];
  return (
    <main className="mx-auto min-h-screen max-w-md bg-neutral-50 px-4 py-6 text-neutral-900">
      <h1 className="text-xl font-semibold">Car</h1>
      {car && (
        <>
          <p className={`mt-4 text-2xl font-semibold ${h.warn ? "text-red-700" : "text-green-800"}`}>{h.text}</p>
          <p className="mt-1 text-neutral-600">Last heard {ago(car.at, now || new Date(car.at).getTime())}. Not live: anything done later isn&apos;t known here.</p>
          <dl className="mt-5 grid grid-cols-2 gap-3">
            {rows.filter((r) => r[1]).map(([k, v]) => (
              <div key={k} className="rounded-lg border bg-white p-3">
                <dt className="text-sm text-neutral-600">{k}</dt>
                <dd className="text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {car.lat != null && car.lng != null && !s.driving && (
            <a className="mt-5 block rounded-lg bg-neutral-900 px-4 py-4 text-center text-lg font-semibold text-white" href={`https://www.google.com/maps/dir/?api=1&destination=${car.lat},${car.lng}&travelmode=walking`}>
              Walk to the car{car.accuracyM ? ` (±${Math.round(car.accuracyM)} m)` : ""}
            </a>
          )}
        </>
      )}
      {note && <p className="mt-5 text-neutral-600">{note}</p>}
    </main>
  );
}
