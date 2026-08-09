"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function JoinButton({
  challengeId,
  joined,
}: {
  challengeId: string;
  joined: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  async function call(leave: boolean) {
    setBusy(true);
    await fetch("/api/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId, leave }),
    });
    setBusy(false);
    setConfirmLeave(false);
    router.refresh();
    if (!leave) router.push(`/c/${challengeId}`);
  }

  if (!joined) {
    return (
      <button
        onClick={() => call(false)}
        disabled={busy}
        className="cta w-full py-3.5 text-sm"
      >
        {busy ? "Joining…" : "Join this challenge"}
      </button>
    );
  }

  return (
    <div className="space-y-2">
      {confirmLeave ? (
        <div className="panel p-4 text-xs">
          <p className="muted">
            Leaving deletes your progress on this one. It also removes you from
            the results entirely, rather than recording you as someone who
            joined and stopped.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => call(true)}
              disabled={busy}
              className="rounded-xl px-3.5 py-2 font-medium"
              style={{
                background: "rgba(239,68,68,.16)",
                border: "1px solid rgba(239,68,68,.5)",
                color: "var(--red)",
              }}
            >
              Leave
            </button>
            <button
              onClick={() => setConfirmLeave(false)}
              className="btn-ghost px-3.5 py-2"
            >
              Stay
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setConfirmLeave(true)}
          className="faint w-full py-2 text-xs transition-colors hover:text-[var(--text)]"
        >
          Leave this challenge
        </button>
      )}
    </div>
  );
}
