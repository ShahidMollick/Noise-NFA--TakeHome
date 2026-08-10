"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Decision =
  | "force_retire"
  | "force_keep"
  | "promote"
  | "demote"
  | "acknowledge_safety";

const LABELS: Record<Decision, { label: string; tone: string; hint: string }> = {
  force_retire: {
    label: "Retire",
    tone: "var(--red)",
    hint: "Removed from the generator pool. No new instances.",
  },
  force_keep: {
    label: "Keep anyway",
    tone: "var(--green)",
    hint: "Overrules the kill rule. Use when the fix is targeting, not deletion.",
  },
  promote: {
    label: "Promote",
    tone: "var(--accent)",
    hint: "Sampled more often from next week's slate.",
  },
  demote: {
    label: "Demote",
    tone: "var(--amber)",
    hint: "Sampled less often, without being removed.",
  },
  acknowledge_safety: {
    label: "Safety reviewed",
    tone: "var(--blue)",
    hint: "Clears the overexertion hold and lets generation resume.",
  },
};

export function DecisionActions({
  archetypeKey,
  current,
  note,
  offer,
}: {
  archetypeKey: string;
  current: Decision | null;
  note: string | null;
  /** Which actions make sense for this archetype's state. Showing all
   *  five everywhere turns a decision queue into a menu. */
  offer: Decision[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Decision | null>(null);
  const [text, setText] = useState("");

  async function send(decision: Decision | null) {
    setBusy(true);
    await fetch("/api/ops/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        decision === null
          ? { archetypeKey, clear: true }
          : { archetypeKey, decision, note: text.trim() || null },
      ),
    });
    setBusy(false);
    setPending(null);
    setText("");
    router.refresh();
  }

  if (current) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <span
          className="chip"
          style={{ borderColor: LABELS[current].tone, color: LABELS[current].tone }}
        >
          {LABELS[current].label} — by an operator
        </span>
        {note && <span className="muted italic">“{note}”</span>}
        <button
          onClick={() => send(null)}
          disabled={busy}
          className="muted underline underline-offset-2 hover:text-[var(--text)]"
        >
          undo
        </button>
      </div>
    );
  }

  if (pending) {
    return (
      <div className="mt-3 space-y-2">
        <p className="muted text-xs">{LABELS[pending].hint}</p>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Why? (optional, but future-you will want it)"
          className="w-full rounded-md px-3 py-2 text-xs outline-none"
          style={{ background: "var(--panel-2)", border: "1px solid var(--line)" }}
        />
        <div className="flex gap-2">
          <button
            onClick={() => send(pending)}
            disabled={busy}
            className="rounded-md px-3 py-1.5 text-xs font-medium"
            style={{ background: LABELS[pending].tone, color: "#04140f" }}
          >
            {busy ? "Saving…" : `Confirm ${LABELS[pending].label.toLowerCase()}`}
          </button>
          <button
            onClick={() => setPending(null)}
            className="muted rounded-md px-3 py-1.5 text-xs"
            style={{ background: "var(--panel-2)" }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {offer.map((d) => (
        <button
          key={d}
          onClick={() => setPending(d)}
          className="rounded-md px-3 py-1.5 text-xs transition-colors"
          style={{
            background: "var(--panel-2)",
            color: LABELS[d].tone,
            border: "1px solid var(--line)",
          }}
        >
          {LABELS[d].label}
        </button>
      ))}
    </div>
  );
}
