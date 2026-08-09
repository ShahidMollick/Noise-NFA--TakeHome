import { currentDay, db } from "./index";
import { isQualifying } from "@/health/activation";
import { declaredBaseline, targetForDay } from "@/domain/policy";
import {
  buildProgress,
  observedBaseline,
  type LoggedDay,
  type Progress,
} from "@/domain/progress";
import { ActivityLevel, type Challenge, type ConstraintFlag } from "@/domain/types";

/* ════════════════════════════════════════════════════════════════
   THE PARTICIPANT SIDE OF THE DATABASE

   Reads and writes for a real person using the app, as opposed to the
   simulated cohort the seeder produces. Both land in the same tables
   on purpose: the operator dashboard should not have a separate,
   privileged view of "real" outcomes, and a real join has to move the
   same funnel a simulated one does or the whole measurement story is
   theatre.
   ════════════════════════════════════════════════════════════════ */

export type StoredChallenge = Challenge & {
  startDay: number;
  cityId: string;
  tier: string;
};

type ChallengeRow = {
  payload: string;
  start_day: number;
  city_id: string;
  tier: string;
};

function hydrate(row: ChallengeRow): StoredChallenge {
  return {
    ...(JSON.parse(row.payload) as Challenge),
    startDay: row.start_day,
    cityId: row.city_id,
    tier: row.tier,
  };
}

export function getChallenge(id: string): StoredChallenge | null {
  const row = db()
    .prepare(
      "SELECT payload, start_day, city_id, tier FROM challenges WHERE id = ?",
    )
    .get(id) as ChallengeRow | undefined;
  return row ? hydrate(row) : null;
}

/* ── Identity ────────────────────────────────────────────────────
   Deliberately thin. There is no account, no password and no profile:
   a participant is a city, a tier and any health constraints they
   declared, because those three are the only things the policy layer
   reads. Anything more would be collected for its own sake. */

export type Participant = {
  id: string;
  cityId: string;
  tier: string;
  constraints: ConstraintFlag[];
  /** Self-reported at onboarding. Null for anyone who arrived before
   *  the question existed, and for the whole simulated cohort. */
  activityLevel: ActivityLevel | null;
  createdDay: number;
};

export function getParticipant(id: string): Participant | null {
  const row = db()
    .prepare(
      "SELECT id, city_id, tier, constraints, activity_level, created_day FROM users WHERE id = ?",
    )
    .get(id) as
    | {
        id: string;
        city_id: string;
        tier: string;
        constraints: string;
        activity_level: string | null;
        created_day: number;
      }
    | undefined;
  if (!row) return null;
  const level = ActivityLevel.safeParse(row.activity_level);
  return {
    id: row.id,
    cityId: row.city_id,
    tier: row.tier,
    constraints: JSON.parse(row.constraints) as ConstraintFlag[],
    activityLevel: level.success ? level.data : null,
    createdDay: row.created_day,
  };
}

export function upsertParticipant(p: {
  id: string;
  cityId: string;
  tier: string;
  constraints: ConstraintFlag[];
  activityLevel: ActivityLevel | null;
}): Participant {
  const existing = getParticipant(p.id);
  db()
    .prepare(
      `INSERT INTO users (id, city_id, tier, self_reported_tier, constraints,
                          activity_level, sim_archetype, sim_ambient, is_real, created_day)
       VALUES (?,?,?,NULL,?,?,'real',1,1,?)
       ON CONFLICT(id) DO UPDATE SET
         city_id = excluded.city_id,
         tier = excluded.tier,
         constraints = excluded.constraints,
         activity_level = excluded.activity_level`,
    )
    .run(
      p.id,
      p.cityId,
      p.tier,
      JSON.stringify(p.constraints),
      p.activityLevel,
      existing?.createdDay ?? currentDay(),
    );
  return getParticipant(p.id)!;
}

/* ── Joins ───────────────────────────────────────────────────── */

export type JoinedChallenge = {
  challenge: StoredChallenge;
  joinedDay: number;
  progress: Progress;
};

export function joinChallenge(userId: string, challengeId: string): number {
  const day = currentDay();
  db()
    .prepare(
      "INSERT OR IGNORE INTO joins (user_id, challenge_id, joined_day) VALUES (?,?,?)",
    )
    .run(userId, challengeId, day);
  return (
    db()
      .prepare(
        "SELECT joined_day FROM joins WHERE user_id = ? AND challenge_id = ?",
      )
      .get(userId, challengeId) as { joined_day: number }
  ).joined_day;
}

export function leaveChallenge(userId: string, challengeId: string) {
  const tx = db().transaction(() => {
    db()
      .prepare("DELETE FROM joins WHERE user_id = ? AND challenge_id = ?")
      .run(userId, challengeId);
    db()
      .prepare(
        "DELETE FROM activity_log WHERE user_id = ? AND challenge_id = ?",
      )
      .run(userId, challengeId);
  });
  tx();
}

export function hasJoined(userId: string, challengeId: string): boolean {
  return Boolean(
    db()
      .prepare(
        "SELECT 1 FROM joins WHERE user_id = ? AND challenge_id = ?",
      )
      .get(userId, challengeId),
  );
}

export function joinedIds(userId: string): Set<string> {
  const rows = db()
    .prepare("SELECT challenge_id FROM joins WHERE user_id = ?")
    .all(userId) as { challenge_id: string }[];
  return new Set(rows.map((r) => r.challenge_id));
}

export function getLogs(userId: string, challengeId: string): LoggedDay[] {
  const rows = db()
    .prepare(
      `SELECT day_index, value, target_that_day, pct_of_target, is_qualifying
       FROM activity_log WHERE user_id = ? AND challenge_id = ?
       ORDER BY day_index`,
    )
    .all(userId, challengeId) as {
    day_index: number;
    value: number;
    target_that_day: number;
    pct_of_target: number;
    is_qualifying: number;
  }[];

  return rows.map((r) => ({
    dayIndex: r.day_index,
    value: r.value,
    targetThatDay: r.target_that_day,
    pctOfTarget: r.pct_of_target,
    isQualifying: r.is_qualifying === 1,
  }));
}

/** What this participant's onboarding answer is worth for this
 *  challenge's metric. Looked up here rather than passed in, so no
 *  caller can accidentally show a screen computed from nothing. */
function declaredFor(userId: string, challenge: Challenge): number | null {
  return declaredBaseline(
    challenge.metric,
    getParticipant(userId)?.activityLevel ?? null,
  );
}

export function progressFor(
  userId: string,
  challenge: StoredChallenge,
  joinedDay: number,
): Progress {
  return buildProgress({
    challenge,
    startDay: challenge.startDay,
    joinedDay,
    today: currentDay(),
    logs: getLogs(userId, challenge.id),
    declaredBaseline: declaredFor(userId, challenge),
  });
}

/** Everything this participant has joined, newest first, with progress
 *  already computed — the home screen needs all of it and there is no
 *  point round-tripping per card. */
export function myChallenges(userId: string): JoinedChallenge[] {
  const rows = db()
    .prepare(
      `SELECT c.payload, c.start_day, c.city_id, c.tier, j.joined_day
       FROM joins j JOIN challenges c ON c.id = j.challenge_id
       WHERE j.user_id = ?
       ORDER BY j.joined_day DESC`,
    )
    .all(userId) as (ChallengeRow & { joined_day: number })[];

  return rows.map((r) => {
    const challenge = hydrate(r);
    return {
      challenge,
      joinedDay: r.joined_day,
      progress: progressFor(userId, challenge, r.joined_day),
    };
  });
}

/* ── Logging a day ───────────────────────────────────────────────

   The one write that matters. Note what it does NOT do: it does not
   take a target or a qualifying verdict from the caller. Both are
   recomputed here from the policy layer, so a hand-crafted request
   cannot post a day that "counts" on its own say-so, and the
   activation floor cannot be bypassed from the client. */

export type LogResult = {
  ok: boolean;
  dayIndex: number;
  target: number;
  qualified: boolean;
  reason?: string;
};

export function logDay(
  userId: string,
  challenge: StoredChallenge,
  value: number,
): LogResult {
  const today = currentDay();
  const dayIndex = today - challenge.startDay;

  if (dayIndex < 0)
    return {
      ok: false,
      dayIndex,
      target: 0,
      qualified: false,
      reason: "This challenge hasn't started yet.",
    };
  if (dayIndex >= challenge.durationDays)
    return {
      ok: false,
      dayIndex,
      target: 0,
      qualified: false,
      reason: "This challenge has already finished.",
    };

  const logs = getLogs(userId, challenge.id);
  /* The SAME fallback the participant's screen uses. If the display
     resolved a declared baseline and the write did not, the app would
     show one bar and score against another — the precise failure the
     qualifying-floor comment warns about, reintroduced one layer
     down. Measured still wins the moment it exists. */
  const baseline =
    observedBaseline(challenge, logs, dayIndex) ??
    declaredFor(userId, challenge);
  const { value: target } = targetForDay(challenge, dayIndex, baseline);

  const qualified = isQualifying({
    metric: challenge.metric,
    value,
    targetThatDay: target,
    ambientBaseline: baseline,
    // A manual entry is a single reported session, so it is treated as
    // one contiguous bout. A real device integration would supply the
    // true longest bout here.
    longestBoutMinutes: challenge.metric === "active_minutes" ? value : undefined,
  });

  db()
    .prepare(
      `INSERT OR REPLACE INTO activity_log
       (user_id, challenge_id, day_index, metric, value, target_that_day,
        pct_of_target, is_qualifying)
       VALUES (?,?,?,?,?,?,?,?)`,
    )
    .run(
      userId,
      challenge.id,
      dayIndex,
      challenge.metric,
      value,
      target,
      target > 0 ? value / target : 0,
      qualified ? 1 : 0,
    );

  return { ok: true, dayIndex, target, qualified };
}
