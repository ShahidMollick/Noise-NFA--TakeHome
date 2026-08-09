import { currentDay, db } from "./index";
import { hashString } from "@/domain/rng";
import type { Challenge } from "@/domain/types";

/** A slate is deterministic per (context, week), so its challenges get
 *  deterministic ids rather than random ones. Without this, every
 *  render would mint a new id for the same challenge and a participant
 *  couldn't hold a link to the thing they joined. */
export function slateChallengeId(
  contextKey: string,
  weekSeed: number,
  archetypeKey: string,
): string {
  return `sl_${hashString(`${contextKey}:${weekSeed}:${archetypeKey}`).toString(36)}`;
}

/** Persist without disturbing an existing start_day.
 *
 *  The slate page re-renders constantly, and saveChallenge is an
 *  INSERT OR REPLACE — so using it here would silently reset the start
 *  date of a live challenge on every page view, moving the finish line
 *  for everyone already inside it. */
export function saveChallengeStable(
  c: Challenge,
  meta: { cityId: string; tier: string; startDay?: number },
) {
  const existing = db()
    .prepare("SELECT start_day FROM challenges WHERE id = ?")
    .get(c.id) as { start_day: number } | undefined;

  saveChallenge(c, {
    cityId: meta.cityId,
    tier: meta.tier,
    startDay: existing?.start_day ?? meta.startDay ?? currentDay(),
  });
}

export function saveChallenge(
  c: Challenge,
  meta: { cityId: string; tier: string; startDay: number },
) {
  db()
    .prepare(
      `INSERT OR REPLACE INTO challenges
       (id,name,pitch,mechanic,metric,difficulty,duration_days,archetype_key,
        context_key,city_id,tier,week_seed,origin,composed_by,reshape_notice,
        payload,start_day,created_at)
       VALUES (@id,@name,@pitch,@mechanic,@metric,@difficulty,@duration_days,
        @archetype_key,@context_key,@city_id,@tier,@week_seed,@origin,
        @composed_by,@reshape_notice,@payload,@start_day,@created_at)`,
    )
    .run({
      id: c.id,
      name: c.name,
      pitch: c.pitch,
      mechanic: c.mechanic,
      metric: c.metric,
      difficulty: c.difficulty,
      duration_days: c.durationDays,
      archetype_key: c.archetypeKey,
      context_key: c.contextKey,
      city_id: meta.cityId,
      tier: meta.tier,
      week_seed: c.weekSeed,
      origin: c.origin,
      composed_by: c.composedBy,
      reshape_notice: c.reshapeNotice,
      payload: JSON.stringify(c),
      start_day: meta.startDay,
      created_at: c.createdAt,
    });

  db()
    .prepare(
      `INSERT OR IGNORE INTO slate_history (context_key, week_seed, archetype_key)
       VALUES (?,?,?)`,
    )
    .run(c.contextKey, c.weekSeed, c.archetypeKey);
}

/** Archetypes used in recent weeks for this context, so a new week
 *  yields a genuinely different slate.
 *
 *  `beforeWeek` is not optional in spirit. Persisting a slate writes its
 *  archetypes into slate_history, so any caller that both SHOWS and
 *  SAVES a week — which the participant's discover page does on every
 *  render — would otherwise read back the week it just wrote and
 *  exclude, for novelty, the exact challenges it had only just
 *  displayed. The slate then reshuffles on every page load and anything
 *  a participant joined disappears from the list. */
export function recentArchetypes(
  contextKey: string,
  weeks = 3,
  beforeWeek?: number,
): Set<string> {
  const rows = (
    beforeWeek === undefined
      ? db()
          .prepare(
            `SELECT DISTINCT archetype_key FROM slate_history
             WHERE context_key = ? ORDER BY week_seed DESC LIMIT ?`,
          )
          .all(contextKey, weeks * 6)
      : db()
          .prepare(
            `SELECT DISTINCT archetype_key FROM slate_history
             WHERE context_key = ? AND week_seed < ?
             ORDER BY week_seed DESC LIMIT ?`,
          )
          .all(contextKey, beforeWeek, weeks * 6)
  ) as { archetype_key: string }[];
  return new Set(rows.map((r) => r.archetype_key));
}

export function saveUser(u: {
  id: string;
  cityId: string;
  tier: string;
  selfReportedTier: string | null;
  constraints: string[];
  simArchetype: string;
  simAmbient: number;
}) {
  db()
    .prepare(
      `INSERT OR REPLACE INTO users
       (id,city_id,tier,self_reported_tier,constraints,sim_archetype,sim_ambient)
       VALUES (?,?,?,?,?,?,?)`,
    )
    .run(
      u.id,
      u.cityId,
      u.tier,
      u.selfReportedTier,
      JSON.stringify(u.constraints),
      u.simArchetype,
      u.simAmbient,
    );
}

export function saveJoin(userId: string, challengeId: string, day: number) {
  db()
    .prepare(
      `INSERT OR IGNORE INTO joins (user_id, challenge_id, joined_day) VALUES (?,?,?)`,
    )
    .run(userId, challengeId, day);
}

export function saveActivity(rows: {
  userId: string;
  challengeId: string;
  dayIndex: number;
  metric: string;
  value: number;
  targetThatDay: number;
  isQualifying: boolean;
}[]) {
  const stmt = db().prepare(
    `INSERT OR REPLACE INTO activity_log
     (user_id,challenge_id,day_index,metric,value,target_that_day,pct_of_target,is_qualifying)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const tx = db().transaction((batch: typeof rows) => {
    for (const r of batch) {
      stmt.run(
        r.userId,
        r.challengeId,
        r.dayIndex,
        r.metric,
        r.value,
        r.targetThatDay,
        r.targetThatDay > 0 ? r.value / r.targetThatDay : 0,
        r.isQualifying ? 1 : 0,
      );
    }
  });
  tx(rows);
}

export function listChallenges(cityId?: string) {
  const sql = cityId
    ? "SELECT * FROM challenges WHERE city_id = ? ORDER BY created_at DESC"
    : "SELECT * FROM challenges ORDER BY created_at DESC";
  const rows = cityId
    ? db().prepare(sql).all(cityId)
    : db().prepare(sql).all();
  return (rows as { payload: string; start_day: number }[]).map((r) => ({
    ...(JSON.parse(r.payload) as Challenge),
    startDay: r.start_day,
  }));
}

/* ── Operator decisions ──────────────────────────────────────────
   The automatic loop is the default, not the authority. An operator
   can retire something the data hasn't condemned yet (a support
   complaint, a legal note, a seasonal call) or keep something the
   rule wants to kill (a challenge that only works in one city, where
   the fix is targeting rather than deletion). Both are recorded with
   a note, because an override with no stated reason is indistinguishable
   from a mistake three weeks later. */

export type OverrideDecision =
  | "force_retire"
  | "force_keep"
  | "promote"
  | "demote"
  | "acknowledge_safety";

export type ArchetypeOverride = {
  archetypeKey: string;
  decision: OverrideDecision;
  note: string | null;
  decidedDay: number;
  decidedAt: string;
};

export function setOverride(
  archetypeKey: string,
  decision: OverrideDecision,
  note: string | null,
) {
  db()
    .prepare(
      `INSERT INTO archetype_overrides
        (archetype_key, decision, note, decided_day, decided_at)
       VALUES (?,?,?,?,?)
       ON CONFLICT(archetype_key) DO UPDATE SET
         decision = excluded.decision,
         note = excluded.note,
         decided_day = excluded.decided_day,
         decided_at = excluded.decided_at`,
    )
    .run(archetypeKey, decision, note, currentDay(), new Date().toISOString());
}

export function clearOverride(archetypeKey: string) {
  db()
    .prepare("DELETE FROM archetype_overrides WHERE archetype_key = ?")
    .run(archetypeKey);
}

export function listOverrides(): Map<string, ArchetypeOverride> {
  const rows = db()
    .prepare("SELECT * FROM archetype_overrides")
    .all() as {
    archetype_key: string;
    decision: OverrideDecision;
    note: string | null;
    decided_day: number;
    decided_at: string;
  }[];
  return new Map(
    rows.map((r) => [
      r.archetype_key,
      {
        archetypeKey: r.archetype_key,
        decision: r.decision,
        note: r.note,
        decidedDay: r.decided_day,
        decidedAt: r.decided_at,
      },
    ]),
  );
}

export function joinCount(challengeId: string): number {
  return (
    db()
      .prepare("SELECT COUNT(*) AS n FROM joins WHERE challenge_id = ?")
      .get(challengeId) as { n: number }
  ).n;
}
