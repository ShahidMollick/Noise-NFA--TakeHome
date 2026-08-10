"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/* The simulated world clock. Every funnel on this page is a function
   of it — activation is measured in a 48h window from the join, repeat
   needs a week past the end — so moving it re-reads the entire
   dashboard. That is why it lives here and not in the participant app. */
export function ClockControl({ day }: { day: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function advance(by: number) {
    setBusy(true);
    await fetch("/api/ops/clock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ advance: by }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <span className="muted text-xs">Simulated day</span>
      <span className="mono text-sm">{day}</span>
      {[1, 7].map((n) => (
        <button
          key={n}
          onClick={() => advance(n)}
          disabled={busy}
          className="mono rounded-md px-2 py-1 text-xs disabled:opacity-50"
          style={{ background: "var(--panel-2)", border: "1px solid var(--line)" }}
        >
          +{n}d
        </button>
      ))}
    </div>
  );
}
