/* ════════════════════════════════════════════════════════════════
   API KEY POOL

   ⚠️  Gemini free-tier quota is enforced PER GOOGLE CLOUD PROJECT,
   not per API key. Three keys minted inside one project share one
   pool, and rotating between them changes nothing — the second key
   429s the moment the first one does.

   Rotation only buys headroom when the keys belong to DIFFERENT
   projects. Set GEMINI_API_KEYS to one key per project.

   The pool below is still worth having: it survives a single
   project being exhausted, and it makes the cooldown explicit
   rather than hidden inside a retry loop.
   ════════════════════════════════════════════════════════════════ */

/** How long a key sits out after a 429. Daily quotas reset at
 *  midnight Pacific, so a short cooldown is right for per-minute
 *  limits and a long one would strand a key that is actually fine. */
const COOLDOWN_MS = 90_000;

type KeyState = { key: string; cooldownUntil: number; failures: number };

let pool: KeyState[] | null = null;
let cursor = 0;

function loadPool(): KeyState[] {
  if (pool) return pool;
  const raw =
    process.env.GEMINI_API_KEYS ?? process.env.GEMINI_API_KEY ?? "";
  const keys = raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  pool = keys.map((key) => ({ key, cooldownUntil: 0, failures: 0 }));
  return pool;
}

export function hasKeys(): boolean {
  return loadPool().length > 0;
}

export function keyCount(): number {
  return loadPool().length;
}

/** Next usable key, round-robin, skipping any in cooldown.
 *  Returns null when every key is exhausted — the caller then
 *  degrades to the deterministic composer. */
export function nextKey(): string | null {
  const p = loadPool();
  if (p.length === 0) return null;
  const now = Date.now();

  for (let i = 0; i < p.length; i++) {
    const state = p[(cursor + i) % p.length];
    if (state.cooldownUntil <= now) {
      cursor = (cursor + i + 1) % p.length;
      return state.key;
    }
  }
  return null;
}

export function reportQuotaExhausted(key: string) {
  const state = loadPool().find((s) => s.key === key);
  if (!state) return;
  state.failures++;
  state.cooldownUntil = Date.now() + COOLDOWN_MS;
  console.warn(
    `[gemini] key …${key.slice(-6)} rate-limited, cooling down ${COOLDOWN_MS / 1000}s ` +
      `(${loadPool().filter((s) => s.cooldownUntil <= Date.now()).length}/${loadPool().length} keys still available)`,
  );
}

export function poolStatus(): {
  total: number;
  available: number;
  cooling: number;
} {
  const p = loadPool();
  const now = Date.now();
  const available = p.filter((s) => s.cooldownUntil <= now).length;
  return { total: p.length, available, cooling: p.length - available };
}

/** Test seam — lets a script reload the pool after changing env. */
export function resetPool() {
  pool = null;
  cursor = 0;
}
