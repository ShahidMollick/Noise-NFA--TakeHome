"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const CONSTRAINTS = [
  {
    id: "injury_recovering",
    label: "Recovering from an injury",
    effect: "caps every target and rules out ramping and head-to-head",
  },
  {
    id: "pregnant_postpartum",
    label: "Pregnant or postpartum",
    effect: "caps targets hard and removes competitive and streak pressure",
  },
  {
    id: "cardiac_or_bp",
    label: "A heart or blood-pressure condition",
    effect: "caps every target and rules out ramping and head-to-head",
  },
];

/* One question, three answers, and it is the difference between a card
   that says "12% more steps than usual" and one that says "about 6,700
   steps a day".

   Phrased as a description of an ordinary day rather than a fitness
   self-assessment. "How active are you?" invites people to answer with
   who they'd like to be, and an over-stated answer sets a target they
   miss on day one. "Mostly sitting / on my feet a fair bit / training
   most days" is something a person can answer accurately without it
   feeling like a judgment. */
const ACTIVITY_OPTIONS = [
  {
    id: "low" as const,
    label: "Mostly sitting",
    detail: "Desk work, not much walking",
  },
  {
    id: "moderate" as const,
    label: "On my feet a fair bit",
    detail: "Errands, a commute, the odd walk",
  },
  {
    id: "high" as const,
    label: "I train most days",
    detail: "A run, the gym, a class",
  },
];

type SearchHit = {
  name: string;
  region: string | null;
  lat: number;
  lon: number;
};

export function OnboardingForm({
  cities,
  detectedId,
}: {
  cities: { id: string; name: string }[];
  detectedId: string;
}) {
  const router = useRouter();
  const [cityId, setCityId] = useState(detectedId);
  const [constraints, setConstraints] = useState<string[]>([]);
  const [activityLevel, setActivityLevel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  /* A place found by search is kept as coordinates until submit, where
     the server snaps it to the nearest supported city. Doing that snap
     on the client would mean trusting the browser to decide which
     cohort someone lands in. */
  const [coords, setCoords] = useState<SearchHit | null>(null);

  async function search(q: string) {
    setQuery(q);
    setCoords(null);
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`);
    const json = await res.json();
    setResults((json.results ?? []).slice(0, 5));
    setSearching(false);
  }

  async function start() {
    setBusy(true);
    const res = await fetch("/api/me", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        coords
          ? { lat: coords.lat, lon: coords.lon, constraints, activityLevel }
          : { cityId, constraints, activityLevel },
      ),
    });
    if (!res.ok) {
      setBusy(false);
      return;
    }
    router.push("/discover");
    router.refresh();
  }

  return (
    <div className="mt-8 space-y-8">
      <section>
        <h2 className="eyebrow">Where are you?</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {cities.map((c) => {
            const on = c.id === cityId && !coords;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setCityId(c.id);
                  setCoords(null);
                  setQuery("");
                  setResults([]);
                }}
                className="chip transition-colors"
                style={{
                  background: on ? "rgba(96,165,250,.16)" : undefined,
                  borderColor: on ? "rgba(96,165,250,.55)" : undefined,
                  color: on ? "var(--sky)" : "var(--muted)",
                }}
              >
                {c.name}
              </button>
            );
          })}
        </div>
        {cityId === detectedId && !coords && (
          <p className="faint mt-2 text-xs">Guessed from your connection.</p>
        )}

        <input
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="Somewhere else? Search any town"
          aria-label="Search for a place"
          className="field mt-3 w-full px-3.5 py-2.5 text-sm"
        />

        {coords ? (
          <p className="mt-2 text-xs" style={{ color: "var(--sky)" }}>
            {coords.name}
            {coords.region ? `, ${coords.region}` : ""} — we&apos;ll use the
            nearest city we build challenges for.
          </p>
        ) : (
          results.length > 0 && (
            <div className="mt-2 space-y-1">
              {results.map((r) => (
                <button
                  key={`${r.lat},${r.lon}`}
                  onClick={() => {
                    setCoords(r);
                    setResults([]);
                    setQuery(r.name);
                  }}
                  className="muted inset block w-full px-3 py-2.5 text-left text-xs transition-colors hover:text-[var(--text)]"
                >
                  {r.name}
                  {r.region ? `, ${r.region}` : ""}
                </button>
              ))}
            </div>
          )
        )}
        {searching && <p className="faint mt-2 text-xs">Searching…</p>}
      </section>

      <section>
        <h2 className="eyebrow">On a normal day</h2>
        <p className="faint mt-1.5 text-xs">
          So we can show you real numbers rather than percentages. Your
          first few days adjust it either way.
        </p>
        <div className="mt-3 space-y-2">
          {ACTIVITY_OPTIONS.map((o) => {
            const on = activityLevel === o.id;
            return (
              <button
                key={o.id}
                onClick={() => setActivityLevel(on ? null : o.id)}
                aria-pressed={on}
                className="panel flex w-full items-center gap-3 p-3.5 text-left transition-colors"
                style={{
                  borderColor: on ? "rgba(96,165,250,.55)" : undefined,
                  background: on ? "rgba(96,165,250,.08)" : undefined,
                }}
              >
                <span
                  className="grid h-4 w-4 shrink-0 place-items-center rounded-full"
                  style={{
                    background: on ? "var(--sky)" : "transparent",
                    border: `1px solid ${on ? "var(--sky)" : "var(--line-strong)"}`,
                  }}
                />
                <span>
                  <span className="block text-sm">{o.label}</span>
                  <span className="faint block text-xs">{o.detail}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="eyebrow">Anything we should work around?</h2>
        <p className="faint mt-1.5 text-xs">
          Optional, and it only ever makes a challenge gentler.
        </p>
        <div className="mt-3 space-y-2">
          {CONSTRAINTS.map((c) => {
            const on = constraints.includes(c.id);
            return (
              <button
                key={c.id}
                onClick={() =>
                  setConstraints((prev) =>
                    on ? prev.filter((x) => x !== c.id) : [...prev, c.id],
                  )
                }
                className="panel flex w-full items-start gap-3 p-3.5 text-left transition-colors"
                style={{
                  borderColor: on ? "rgba(96,165,250,.55)" : undefined,
                }}
              >
                <span
                  className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[6px] text-[10px]"
                  style={{
                    background: on ? "var(--sky)" : "transparent",
                    border: `1px solid ${on ? "var(--sky)" : "var(--line-strong)"}`,
                    color: "#06121f",
                  }}
                >
                  {on ? "✓" : ""}
                </span>
                <span>
                  <span className="block text-sm">{c.label}</span>
                  <span className="faint block text-xs">{c.effect}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <button
        onClick={start}
        disabled={busy}
        className="cta w-full py-3.5 text-sm"
      >
        {busy ? "Setting up…" : "See this week's challenges"}
      </button>
    </div>
  );
}
