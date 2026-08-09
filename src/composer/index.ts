import { cacheStats } from "./cache";
import { DeterministicComposer } from "./deterministic";
import { hasKeys, poolStatus } from "./keys";
import { GeminiComposer } from "./gemini";
import type { ChallengeComposer, IntentParser } from "./types";

export * from "./types";
export { DeterministicComposer, GeminiComposer };
export { poolStatus, hasKeys } from "./keys";
export { cacheStats } from "./cache";

/* Provider selection is a config detail, not an architectural one.
   With no key the app runs fully on the deterministic path, which
   is why a reviewer can clone this repo and see a working slate
   without signing up for anything. */
export function getComposer(): ChallengeComposer {
  const mode = process.env.COMPOSER ?? (hasKeys() ? "gemini" : "deterministic");
  if (mode === "gemini" && hasKeys()) return new GeminiComposer();
  return new DeterministicComposer();
}

/** Free-text parsing genuinely needs a model — the input space is
 *  unbounded. Returns null when no provider is configured, and the
 *  caller falls back to keyword matching. */
export function getIntentParser(): IntentParser | null {
  if (!hasKeys() || process.env.COMPOSER === "deterministic") return null;
  return new GeminiComposer();
}

export function composerStatus(): {
  active: string;
  llmAvailable: boolean;
  reason: string;
} {
  const mode = process.env.COMPOSER ?? (hasKeys() ? "gemini" : "deterministic");
  const pool = poolStatus();
  if (mode === "gemini" && hasKeys())
    return {
      active: "gemini",
      llmAvailable: true,
      reason: `${pool.available}/${pool.total} key${pool.total === 1 ? "" : "s"} available, ${cacheStats().entries} cached responses`,
    };
  return {
    active: "deterministic",
    llmAvailable: false,
    reason: hasKeys()
      ? "COMPOSER=deterministic set explicitly"
      : "no GEMINI_API_KEYS — running on the offline composer",
  };
}
