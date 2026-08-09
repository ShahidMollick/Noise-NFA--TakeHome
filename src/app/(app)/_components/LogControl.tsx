"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MetricId } from "@/domain/types";

type Props = {
  challengeId: string;
  metric: MetricId;
  target: number;
  unit: string;
  loggedValue: number | null;
  /** Suppresses the "under the bar" nudge while the challenge is still
   *  measuring the participant's baseline — during calibration there is
   *  no real bar to be under yet. */
  calibrating: boolean;
};

/* Input shapes, per metric. A number pad for a step count and a single
   tap for "did you train today" are not the same interaction, and
   forcing both through one generic field is how logging becomes a
   chore people stop doing on day four. */
const INPUT: Record<
  MetricId,
  { step: number; suggest: (t: number) => number; help: string }
> = {
  steps: {
    step: 100,
    suggest: (t) => Math.round(t / 100) * 100,
    help: "From your phone's step count.",
  },
  active_minutes: {
    step: 5,
    suggest: (t) => Math.round(t),
    help: "Minutes of real movement, in stretches of 10 or more.",
  },
  sleep_hours: {
    step: 0.5,
    suggest: () => 7.5,
    help: "Hours slept last night.",
  },
  workouts_logged: { step: 1, suggest: () => 1, help: "" },
  streak_days: { step: 1, suggest: () => 1, help: "" },
};

export function LogControl({
  challengeId,
  metric,
  target,
  unit,
  loggedValue,
  calibrating,
}: Props) {
  const cfg = INPUT[metric];
  const router = useRouter();
  const [value, setValue] = useState<string>(
    String(loggedValue ?? cfg.suggest(target)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ qualified: boolean } | null>(null);

  async function submit(v: number) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId, value: v }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "Couldn't save that.");
      return;
    }
    setResult({ qualified: json.qualified });
    router.refresh();
  }

  const isTap = metric === "workouts_logged";
  const alreadyLogged = loggedValue !== null;

  return (
    <div className="space-y-3">
      {isTap ? (
        <button
          onClick={() => submit(1)}
          disabled={busy || alreadyLogged}
          className="cta w-full py-3.5 text-sm"
        >
          {alreadyLogged
            ? "Logged for today"
            : busy
              ? "Saving…"
              : "I trained today"}
        </button>
      ) : (
        <>
          <div className="field flex items-center gap-2 px-4 py-3 focus-within:border-[rgba(96,165,250,.6)]">
            <input
              type="number"
              inputMode="decimal"
              step={cfg.step}
              min={0}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-label={`Today's ${unit}`}
              className="num w-full bg-transparent text-2xl font-semibold outline-none"
            />
            <span className="faint shrink-0 text-sm">{unit}</span>
          </div>
          <button
            onClick={() => submit(Number(value))}
            disabled={busy || value === ""}
            className="cta w-full py-3 text-sm"
          >
            {busy ? "Saving…" : alreadyLogged ? "Update today" : "Log today"}
          </button>
        </>
      )}

      {cfg.help && !result && <p className="faint text-xs">{cfg.help}</p>}

      {error && (
        <p className="text-xs" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}

      {result &&
        (result.qualified ? (
          <p
            className="flex items-center gap-1.5 text-xs"
            style={{ color: "var(--green)" }}
          >
            <span>✓</span> Counted. That&apos;s today done.
          </p>
        ) : calibrating ? (
          <p className="muted text-xs">
            Saved. These first days are just measuring your normal — nothing to
            hit yet.
          </p>
        ) : (
          /* Deliberately not framed as a failure. The completion rule
             already has spare days built into it; telling someone they
             blew it on day three is how you lose them on day four. */
          <p className="muted text-xs">
            Saved — under today&apos;s bar, so it doesn&apos;t tick the day off.
            You have spare days for exactly this.
          </p>
        ))}
    </div>
  );
}
