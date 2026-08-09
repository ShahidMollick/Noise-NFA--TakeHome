import { currentDay, db } from "@/db";
import { listOverrides, type ArchetypeOverride } from "@/db/repo";
import { isComplete, type LoggedDay } from "@/domain/progress";
import type { Challenge } from "@/domain/types";
import {
  ACTIVATION_WINDOW_DAYS,
  GUARDRAIL,
  type Funnel,
  type HealthVerdict,
  verdict,
} from "./framework";

type ChallengeRow = {
  id: string;
  name: string;
  metric: string;
  mechanic: string;
  difficulty: string;
  duration_days: number;
  archetype_key: string;
  city_id: string;
  tier: string;
  week_seed: number;
  origin: string;
  composed_by: string;
  start_day: number;
  payload: string;
};

type ActivityRow = {
  user_id: string;
  challenge_id: string;
  day_index: number;
  value: number;
  target_that_day: number;
  pct_of_target: number;
  is_qualifying: number;
};

const EMPTY_FUNNEL: Funnel = {
  joins: 0,
  activated: 0,
  survivedMidpoint: 0,
  completed: 0,
  repeated: 0,
  activationRate: 0,
  midpointSurvival: 0,
  completionRate: 0,
  repeatRate: 0,
  medianPctOfTarget: 0,
  pctOfTargetHistogram: new Array(10).fill(0),
  overshootParticipantRate: 0,
  tiersObserved: 0,
  weekInstances: 0,
};

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function toLoggedDays(rows: ActivityRow[]): LoggedDay[] {
  return rows.map((r) => ({
    dayIndex: r.day_index,
    value: r.value,
    targetThatDay: r.target_that_day,
    pctOfTarget: r.pct_of_target,
    isQualifying: r.is_qualifying === 1,
  }));
}

type Accum = {
  challenges: ChallengeRow[];
  joins: Map<string, number>; // userId -> joinedDay
  perUser: Map<string, ActivityRow[]>;
};

function buildFunnel(
  acc: Accum,
  parsed: Map<string, Challenge>,
  repeatByUser: Map<string, number[]>,
): Funnel {
  const today = currentDay();
  const startByChallenge = new Map(
    acc.challenges.map((c) => [c.id, c.start_day]),
  );
  const durationByChallenge = new Map(
    acc.challenges.map((c) => [c.id, c.duration_days]),
  );

  const joins = acc.joins.size;
  if (joins === 0) return { ...EMPTY_FUNNEL };

  let activated = 0;
  let survived = 0;
  let completed = 0;
  let repeated = 0;
  let overshooting = 0;
  const allPcts: number[] = [];
  const histogram = new Array(10).fill(0);

  for (const [key, joinedDay] of acc.joins) {
    const [userId, challengeId] = key.split("|");
    const rows = acc.perUser.get(key) ?? [];
    const start = startByChallenge.get(challengeId) ?? 0;
    const duration = durationByChallenge.get(challengeId) ?? 1;
    const challenge = parsed.get(challengeId);

    /* ACTIVATION WINDOW = 48h from max(join, start).
       Someone who joins three days before a challenge opens must not
       be scored as failed-to-start. */
    const windowStart = Math.max(joinedDay, start);
    const windowEnd = windowStart + ACTIVATION_WINDOW_DAYS;

    const qualifying = rows.filter((r) => r.is_qualifying === 1);

    const didActivate = qualifying.some((r) => {
      const absoluteDay = start + r.day_index;
      return absoluteDay >= windowStart && absoluteDay <= windowEnd;
    });
    if (didActivate) activated++;

    /* MIDPOINT SURVIVAL IS NESTED INSIDE ACTIVATION.

       Counting it independently let it exceed activation — someone who
       never started in the first 48h but logged a day in week two was
       scored as having "survived the midpoint" of a challenge they
       never began. The funnel then ran uphill, which is not a rendering
       bug but a definition one.

       Conditioning on activation also makes the diagnostic say what it
       is supposed to say: OF THE PEOPLE WHO ACTUALLY STARTED, how many
       were still going at halfway. That is the question whose answer
       means "the duration is wrong". */
    const midpoint = Math.floor(duration / 2);
    if (didActivate && qualifying.some((r) => r.day_index >= midpoint))
      survived++;

    /* Completion is decided by the SAME function the participant's own
       screen calls. Re-deriving it here is how the two quietly drift
       until an operator is retiring archetypes on a definition of
       "done" that nobody using the app has ever seen. */
    if (challenge) {
      const ended = today >= start + duration;
      if (ended && isComplete(challenge, toLoggedDays(rows))) completed++;
    }

    for (const r of rows) {
      allPcts.push(r.pct_of_target);
      const bucket = Math.min(9, Math.floor(r.pct_of_target * 10));
      if (bucket >= 0) histogram[bucket]++;
    }

    const bigDays = rows.filter(
      (r) => r.pct_of_target >= GUARDRAIL.overshootMultiple,
    ).length;
    if (bigDays >= GUARDRAIL.overshootDaysToFlag) overshooting++;

    /* REPEAT — the north star. Did this participant join another
       challenge within a week of this one ending? */
    const end = start + duration;
    const otherJoins = repeatByUser.get(userId) ?? [];
    if (otherJoins.some((d) => d >= end && d <= end + 7)) repeated++;
  }

  const tiers = new Set(acc.challenges.map((c) => c.tier)).size;
  const weeks = new Set(acc.challenges.map((c) => c.week_seed)).size;

  return {
    joins,
    activated,
    survivedMidpoint: survived,
    completed,
    repeated,
    activationRate: activated / joins,
    midpointSurvival: survived / joins,
    completionRate: completed / joins,
    repeatRate: repeated / joins,
    medianPctOfTarget: median(allPcts),
    pctOfTargetHistogram: histogram,
    overshootParticipantRate: overshooting / joins,
    tiersObserved: tiers,
    weekInstances: weeks,
  };
}

function loadAccum(challengeIds: string[]): Accum {
  const d = db();
  if (challengeIds.length === 0)
    return { challenges: [], joins: new Map(), perUser: new Map() };

  const ph = challengeIds.map(() => "?").join(",");
  const challenges = d
    .prepare(`SELECT * FROM challenges WHERE id IN (${ph})`)
    .all(...challengeIds) as ChallengeRow[];

  const joinRows = d
    .prepare(
      `SELECT user_id, challenge_id, joined_day FROM joins WHERE challenge_id IN (${ph})`,
    )
    .all(...challengeIds) as {
    user_id: string;
    challenge_id: string;
    joined_day: number;
  }[];

  const activity = d
    .prepare(`SELECT * FROM activity_log WHERE challenge_id IN (${ph})`)
    .all(...challengeIds) as ActivityRow[];

  const joins = new Map<string, number>();
  for (const j of joinRows)
    joins.set(`${j.user_id}|${j.challenge_id}`, j.joined_day);

  const perUser = new Map<string, ActivityRow[]>();
  for (const a of activity) {
    const k = `${a.user_id}|${a.challenge_id}`;
    const list = perUser.get(k) ?? [];
    list.push(a);
    perUser.set(k, list);
  }

  return { challenges, joins, perUser };
}

function parseChallenges(rows: ChallengeRow[]): Map<string, Challenge> {
  return new Map(
    rows.map((r) => [r.id, JSON.parse(r.payload) as Challenge]),
  );
}

/** All join days per user, used for the repeat-rate calculation. */
function allJoinsByUser(): Map<string, number[]> {
  const rows = db()
    .prepare("SELECT user_id, joined_day FROM joins")
    .all() as { user_id: string; joined_day: number }[];
  const m = new Map<string, number[]>();
  for (const r of rows) {
    const list = m.get(r.user_id) ?? [];
    list.push(r.joined_day);
    m.set(r.user_id, list);
  }
  return m;
}

export type ChallengeHealth = {
  challengeId: string;
  name: string;
  archetypeKey: string;
  cityId: string;
  tier: string;
  metric: string;
  mechanic: string;
  difficulty: string;
  origin: string;
  composedBy: string;
  funnel: Funnel;
  verdict: HealthVerdict;
};

export function challengeHealth(): ChallengeHealth[] {
  const rows = db()
    .prepare("SELECT * FROM challenges ORDER BY created_at DESC")
    .all() as ChallengeRow[];
  const repeats = allJoinsByUser();

  return rows.map((row) => {
    const acc = loadAccum([row.id]);
    const parsed = parseChallenges(acc.challenges);
    const funnel = buildFunnel(acc, parsed, repeats);
    return {
      challengeId: row.id,
      name: row.name,
      archetypeKey: row.archetype_key,
      cityId: row.city_id,
      tier: row.tier,
      metric: row.metric,
      mechanic: row.mechanic,
      difficulty: row.difficulty,
      origin: row.origin,
      composedBy: row.composed_by,
      funnel,
      verdict: verdict(funnel),
    };
  });
}

export type ArchetypeHealth = {
  archetypeKey: string;
  instances: number;
  cities: string[];
  funnel: Funnel;
  /** What the rules say, from the data alone. */
  verdict: HealthVerdict;
  /** What a human decided, if anything. Kept separate from the verdict
   *  rather than folded into it, so the screen can show an operator
   *  overruling the system instead of hiding the disagreement. */
  override: ArchetypeOverride | null;
  /** Whether this archetype is currently allowed into new slates. */
  inGeneration: boolean;
  /** Per-tier split. No kill decision is taken on the aggregate
   *  alone — a challenge can thrive in metros and die in tier-2. */
  byTier: Record<string, { joins: number; activationRate: number }>;
};

/* ── THE UNIT OF ANALYSIS ────────────────────────────────────────
   You do not kill "Mumbai Monsoon Stair Streak, week of July 14".
   You kill the ARCHETYPE — mechanic × metric × difficulty — after it
   fails across cities and weeks. One instance at n=50 is noise; the
   archetype accumulates evidence. This is the difference between a
   dashboard and a system that learns. */
export function archetypeHealth(): ArchetypeHealth[] {
  const rows = db().prepare("SELECT * FROM challenges").all() as ChallengeRow[];
  const repeats = allJoinsByUser();
  const overrides = listOverrides();

  const groups = new Map<string, ChallengeRow[]>();
  for (const r of rows) {
    const list = groups.get(r.archetype_key) ?? [];
    list.push(r);
    groups.set(r.archetype_key, list);
  }

  return [...groups.entries()]
    .map(([key, instances]) => {
      const acc = loadAccum(instances.map((i) => i.id));
      const parsed = parseChallenges(acc.challenges);
      const funnel = buildFunnel(acc, parsed, repeats);

      const byTier: Record<string, { joins: number; activationRate: number }> =
        {};
      for (const tier of new Set(instances.map((i) => i.tier))) {
        const ids = instances.filter((i) => i.tier === tier).map((i) => i.id);
        const tierAcc = loadAccum(ids);
        const tierFunnel = buildFunnel(
          tierAcc,
          parseChallenges(tierAcc.challenges),
          repeats,
        );
        byTier[tier] = {
          joins: tierFunnel.joins,
          activationRate: tierFunnel.activationRate,
        };
      }

      const v = verdict(funnel);
      const override = overrides.get(key) ?? null;

      return {
        archetypeKey: key,
        instances: instances.length,
        cities: [...new Set(instances.map((i) => i.city_id))],
        funnel,
        verdict: v,
        override,
        inGeneration: isInGeneration(v, override, funnel),
        byTier,
      };
    })
    .sort((a, b) => a.funnel.activationRate - b.funnel.activationRate);
}

/** The one place that decides whether an archetype may still be
 *  generated. A human decision beats the automatic rule in both
 *  directions — that is the entire point of having an operator. */
function isInGeneration(
  v: HealthVerdict,
  override: ArchetypeOverride | null,
  f: Funnel,
): boolean {
  if (override?.decision === "force_retire") return false;
  if (override?.decision === "force_keep") return true;
  if (v.state === "retire") return false;
  // A live safety review pauses generation until it is acknowledged.
  if (
    v.state === "review" &&
    override?.decision !== "acknowledge_safety" &&
    f.joins > 0
  )
    return false;
  return true;
}

/* ── THE CLOSED LOOP ─────────────────────────────────────────────
   Health outcomes feed back into generation. Archetypes that repeat
   well are sampled more often; archetypes that fail activation are
   demoted toward zero and eventually excluded. This is what makes
   the system improve without a human, rather than merely run
   without one. */
export function generatorWeights(): {
  weights: Record<string, number>;
  retired: Set<string>;
} {
  const weights: Record<string, number> = {};
  const retired = new Set<string>();

  for (const a of archetypeHealth()) {
    if (!a.inGeneration) {
      retired.add(a.archetypeKey);
      weights[a.archetypeKey] = 0;
      continue;
    }

    /* A forced keep or a manual promote is a statement about an
       archetype we do not yet have the evidence to judge, so it takes
       effect immediately rather than waiting for n ≥ 10. */
    if (a.override?.decision === "promote") {
      weights[a.archetypeKey] = 1.8;
      continue;
    }
    if (a.override?.decision === "demote") {
      weights[a.archetypeKey] = 0.3;
      continue;
    }

    if (a.funnel.joins < 10) continue; // not enough signal to reweight

    // Centred on 1: promote lifts toward ~1.6, tune drops toward ~0.5.
    const base = 0.5 + a.funnel.repeatRate + a.funnel.activationRate * 0.5;
    weights[a.archetypeKey] =
      a.verdict.state === "tune" ? Math.min(base, 0.6) : base;
  }

  return { weights, retired };
}

/* ════════════════════════════════════════════════════════════════
   VIEWS FOR THE OPERATOR SCREEN

   Everything below is aggregation for display. It computes no new
   judgments — the verdict logic lives in framework.ts and nowhere
   else, so a chart can never quietly disagree with the decision queue
   sitting above it.
   ════════════════════════════════════════════════════════════════ */

/** Population funnel across every challenge. The headline numbers. */
export function overallFunnel(): Funnel {
  const ids = (
    db().prepare("SELECT id FROM challenges").all() as { id: string }[]
  ).map((r) => r.id);
  const acc = loadAccum(ids);
  return buildFunnel(acc, parseChallenges(acc.challenges), allJoinsByUser());
}

export type TrendPoint = {
  weekSeed: number;
  joins: number;
  activationRate: number;
  midpointSurvival: number;
  completionRate: number;
  repeatRate: number;
};

/* ── THE TIMING PROBLEM, MADE VISIBLE ────────────────────────────
   Repeat rate cannot be observed until a challenge has ended and a
   re-join window has passed — two to five weeks — while the generator
   refreshes weekly. So the most recent points on this series are
   structurally incomplete for the north star, and reading a dip there
   as a regression is the easiest mistake this dashboard could invite.
   `maturedForRepeat` marks which weeks are old enough to trust. */
export function weeklyTrend(): (TrendPoint & { maturedForRepeat: boolean })[] {
  const rows = db()
    .prepare(
      `SELECT week_seed, id, start_day, duration_days FROM challenges
       ORDER BY week_seed`,
    )
    .all() as {
    week_seed: number;
    id: string;
    start_day: number;
    duration_days: number;
  }[];

  const today = currentDay();
  const repeats = allJoinsByUser();
  const byWeek = new Map<string, { ids: string[]; lastEnd: number }>();

  for (const r of rows) {
    const bucket = byWeek.get(String(r.week_seed)) ?? { ids: [], lastEnd: 0 };
    bucket.ids.push(r.id);
    bucket.lastEnd = Math.max(bucket.lastEnd, r.start_day + r.duration_days);
    byWeek.set(String(r.week_seed), bucket);
  }

  return [...byWeek.entries()]
    .map(([week, bucket]) => {
      const acc = loadAccum(bucket.ids);
      const f = buildFunnel(acc, parseChallenges(acc.challenges), repeats);
      return {
        weekSeed: Number(week),
        joins: f.joins,
        activationRate: f.activationRate,
        midpointSurvival: f.midpointSurvival,
        completionRate: f.completionRate,
        repeatRate: f.repeatRate,
        // 7 days is the re-join window the repeat metric itself uses.
        maturedForRepeat: today >= bucket.lastEnd + 7,
      };
    })
    .sort((a, b) => a.weekSeed - b.weekSeed);
}

export type Segment = {
  key: string;
  label: string;
  joins: number;
  activationRate: number;
  completionRate: number;
  repeatRate: number;
};

export type SegmentDimension = "tier" | "metric" | "mechanic" | "city_id";

/** Segment the population on one column. Tier is the load-bearing one
 *  — the kill rule refuses to fire on an aggregate precisely because a
 *  challenge can thrive in metros and die in smaller cities — but
 *  metric and mechanic are where a product decision usually lands. */
export function segmentHealth(dimension: SegmentDimension): Segment[] {
  const rows = db()
    .prepare(`SELECT id, ${dimension} AS seg FROM challenges`)
    .all() as { id: string; seg: string }[];

  const repeats = allJoinsByUser();
  const groups = new Map<string, string[]>();
  for (const r of rows) {
    const list = groups.get(r.seg) ?? [];
    list.push(r.id);
    groups.set(r.seg, list);
  }

  return [...groups.entries()]
    .map(([key, ids]) => {
      const acc = loadAccum(ids);
      const f = buildFunnel(acc, parseChallenges(acc.challenges), repeats);
      return {
        key,
        label: key.replace(/_/g, " "),
        joins: f.joins,
        activationRate: f.activationRate,
        completionRate: f.completionRate,
        repeatRate: f.repeatRate,
      };
    })
    .filter((s) => s.joins > 0)
    .sort((a, b) => b.joins - a.joins);
}

/** How much of what the dashboard shows is real people versus the
 *  seeded cohort. An operator reading a 2,700-join funnel deserves to
 *  know it is mostly simulation. */
export function dataProvenance(): { realUsers: number; simUsers: number; realJoins: number } {
  const d = db();
  const real = (
    d.prepare("SELECT COUNT(*) AS n FROM users WHERE is_real = 1").get() as {
      n: number;
    }
  ).n;
  const sim = (
    d.prepare("SELECT COUNT(*) AS n FROM users WHERE is_real = 0").get() as {
      n: number;
    }
  ).n;
  const realJoins = (
    d
      .prepare(
        `SELECT COUNT(*) AS n FROM joins j JOIN users u ON u.id = j.user_id
         WHERE u.is_real = 1`,
      )
      .get() as { n: number }
  ).n;
  return { realUsers: real, simUsers: sim, realJoins };
}
