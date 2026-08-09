"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Glow } from "@/components/brand";

const EXAMPLES = [
  "help me sleep earlier",
  "move more with my team after work",
  "get back into running after my knee injury",
  "lose 10kg this month, hardcore",
];

type Built = {
  id: string;
  name: string;
  pitch: string;
  durationDays: number;
  metricLabel: string;
  unit: string;
  completionRule: string;
  openingTarget: string;
  isRelative: boolean;
};

type Response = {
  outcome:
    | { kind: "built"; reshapeNotice: string | null }
    | { kind: "refused"; reason: string; suggestion: string };
  challenge?: Built;
};

/* Build-your-own is not a separate product from the weekly slate —
   it's the same challenge object reached through a different door, and
   it lands the participant in the identical tracker. The only thing
   that differs is that we may have had to change what they asked for,
   which is stated plainly rather than hidden. */
export default function GoalPage() {
  const router = useRouter();
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const [result, setResult] = useState<Response | null>(null);

  async function submit(text: string) {
    if (text.trim().length < 3) return;
    setBusy(true);
    setResult(null);
    const res = await fetch("/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goal: text }),
    });
    setResult(await res.json());
    setBusy(false);
  }

  async function start(id: string) {
    setJoining(true);
    await fetch("/api/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId: id }),
    });
    router.push(`/c/${id}`);
  }

  const built =
    result?.outcome.kind === "built" && result.challenge
      ? result.challenge
      : null;

  return (
    <>
      <Glow tone="violet" />
      <div className="above space-y-5">
        <header>
          <h1 className="display text-[2rem]">Your own goal</h1>
          <p className="muted mt-1 text-sm">
            Say what you want in your own words. We&apos;ll turn it into
            something your phone can actually track, and tell you if we had to
            change it.
          </p>
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(goal);
          }}
          className="space-y-3"
        >
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={3}
            placeholder="e.g. I want to move more with my team after work"
            aria-label="Your goal"
            className="field w-full resize-none px-4 py-3.5 text-sm"
          />
          <button
            type="submit"
            disabled={busy || goal.trim().length < 3}
            className="cta w-full py-3 text-sm"
          >
            {busy ? "Building…" : "Build my challenge"}
          </button>
        </form>

        {!result && (
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <button
                key={e}
                onClick={() => {
                  setGoal(e);
                  submit(e);
                }}
                className="chip muted transition-colors hover:text-[var(--text)]"
              >
                {e}
              </button>
            ))}
          </div>
        )}

        {result?.outcome.kind === "refused" && (
          <div
            className="panel p-5"
            style={{ borderColor: "rgba(251,191,36,.45)" }}
          >
            <div className="eyebrow" style={{ color: "var(--gold)" }}>
              We can&apos;t build that one
            </div>
            <p className="mt-2 text-sm">{result.outcome.reason}</p>
            <p className="muted mt-2 text-sm">{result.outcome.suggestion}</p>
          </div>
        )}

        {built && (
          <div className="space-y-4">
            <div className="panel p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-base font-semibold tracking-tight">
                  {built.name}
                </h2>
                <span className="chip faint shrink-0">
                  {built.durationDays}d
                </span>
              </div>
              <p className="muted mt-1.5 text-sm">{built.pitch}</p>

              <dl
                className="mt-4 space-y-2.5 border-t pt-3 text-xs"
                style={{ borderColor: "var(--line)" }}
              >
                <div className="flex gap-3">
                  <dt className="faint w-20 shrink-0">Each day</dt>
                  <dd>
                    {built.isRelative
                      ? `${built.metricLabel}, from your own baseline`
                      : built.openingTarget}
                  </dd>
                </div>
                <div className="flex gap-3">
                  <dt className="faint w-20 shrink-0">To finish</dt>
                  <dd>{built.completionRule}</dd>
                </div>
              </dl>
            </div>

            {result?.outcome.kind === "built" &&
              result.outcome.reshapeNotice && (
                <div
                  className="rounded-2xl p-4 text-sm"
                  style={{
                    background: "rgba(251,191,36,.07)",
                    borderLeft: "3px solid var(--gold)",
                  }}
                >
                  <div className="eyebrow" style={{ color: "var(--gold)" }}>
                    We changed what you asked for — here&apos;s why
                  </div>
                  <p className="muted mt-1.5">{result.outcome.reshapeNotice}</p>
                </div>
              )}

            <button
              onClick={() => start(built.id)}
              disabled={joining}
              className="cta w-full py-3.5 text-sm"
            >
              {joining ? "Starting…" : "Start this challenge"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
