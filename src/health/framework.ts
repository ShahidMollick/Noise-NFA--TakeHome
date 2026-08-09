/* ════════════════════════════════════════════════════════════════
   THE CHALLENGE-HEALTH FRAMEWORK

   Stated plainly, because this is the part of the system that
   actually decides what survives.

   ── THE REFRAME ─────────────────────────────────────────────────
   The challenge is not the product. The habit is.

   NFA's stated bet is engagement-first: challenges and streaks
   build a daily habit before any paywall appears. So a challenge
   with 90% completion and zero repeat joins is a FAILURE — it
   entertained someone for a week and returned them to baseline.
   A challenge with 55% completion and 70% repeat is a triumph.

   Everything below follows from that.

   ── FOUR METRICS, FOUR DIFFERENT JOBS ───────────────────────────
   These are deliberately not one number.

   NORTH STAR    repeat rate — the only measure of habit formation,
                 and therefore the only measure of the strategic bet
   KILL TRIGGER  activation rate — the one failure that condemns the
                 challenge itself rather than its configuration
   DIAGNOSTICS   midpoint survival, median % of target, completion
                 (bucketed both ways) — these tell you WHAT to fix
   GUARDRAILS    too-easy drift, overshoot rate — these catch the
                 system gaming its own objective

   ── WHY ACTIVATION IS THE KILL TRIGGER ──────────────────────────
   Every other failure is fixable by changing something:

     low joins        → the pitch is wrong        → re-pitch
     low completion,
       healthy activation
                      → the target is wrong       → tune the number
     low midpoint survival
                      → the duration is wrong     → shorten it
     LOW ACTIVATION   → the CONCEPT is broken     → kill it

   Activation failure means people wanted it — they joined — and
   then could not start. You cannot tune your way out of that.

   ── WHAT WE DELIBERATELY DO NOT MEASURE ─────────────────────────
   Joins as success. DAU. Total minutes logged. Every one of them
   goes up when you do the wrong thing.
   ════════════════════════════════════════════════════════════════ */

import type { Difficulty, MechanicId, MetricId } from "@/domain/types";

/* ── Activation ────────────────────────────────────────────────── */

/** Hours from max(join, challenge start) in which a participant
 *  must make a real attempt. Two days, so a single busy evening
 *  doesn't score someone as failed-to-start. */
export const ACTIVATION_WINDOW_DAYS = 2;

/** Fraction of that day's target that counts as a genuine attempt.
 *  Deliberately NOT 1.0: activation asks "could they start?", not
 *  "did they succeed?". Requiring 100% collapses activation into
 *  completion and destroys its diagnostic value. */
export const ACTIVATION_PCT_THRESHOLD = 0.5;

/* ── The kill rule ─────────────────────────────────────────────── */

export const KILL = {
  /** Below this, the concept is broken. */
  activationRate: 0.4,
  /** Never kill on noise. */
  minJoins: 50,
  /** A challenge that thrives in metros and dies in smaller cities
   *  is a TARGETING problem, not a dead concept. Killing on the
   *  aggregate would delete something that works for half the user
   *  base — so the failure must hold across tiers. */
  minCityTiers: 2,
  /** And across more than one week, so a single bad instance
   *  (a festival clash, an app outage) can't condemn an archetype. */
  minWeekInstances: 2,
} as const;

/* ── Guardrails: catching the optimiser cheating ────────────────── */

export const GUARDRAIL = {
  /** The Goodhart failure. If the generator is rewarded on
   *  activation, it will discover that trivially easy challenges
   *  maximise it — 100% activation, zero habit value. A challenge
   *  clearing BOTH of these is flagged TOO_EASY and demoted, not
   *  celebrated. */
  tooEasyActivation: 0.9,
  tooEasyCompletion: 0.85,

  /** The safety failure. Participants massively exceeding target is
   *  not a win in a health product — it is an overexertion signal.
   *  Surfaced as a warning on the operator screen. */
  overshootMultiple: 2,
  overshootDaysToFlag: 3,
  overshootParticipantRate: 0.15,
} as const;

/* ── Composite health score ────────────────────────────────────── */

/** Weights are stated here rather than inlined so they are arguable
 *  in review. Repeat rate carries the most weight because it is the
 *  north star; completion carries the least because on its own it
 *  rewards challenges that are too easy. */
export const HEALTH_WEIGHTS = {
  repeatRate: 0.35,
  activationRate: 0.3,
  midpointSurvival: 0.25,
  completionRate: 0.1,
} as const;

/** Completion is scored against a target BAND, not maximised. Both
 *  ends are failures: too low means the target is out of reach, too
 *  high means no habit was built. */
export const COMPLETION_SWEET_SPOT = { min: 0.35, max: 0.7 } as const;

export function scoreCompletion(rate: number): number {
  const { min, max } = COMPLETION_SWEET_SPOT;
  if (rate >= min && rate <= max) return 1;
  if (rate < min) return Math.max(0, rate / min);
  // Falls away above the band rather than being clamped at 1.
  return Math.max(0, 1 - (rate - max) / (1 - max));
}

export type OperatorState = "promote" | "keep" | "tune" | "retire" | "review";

export type HealthVerdict = {
  state: OperatorState;
  /** The single number that triggered the state, in plain words.
   *  The operator screen shows this, never a bare score. */
  reason: string;
  /** What to actually do. */
  action: string;
  score: number;
};

export type Funnel = {
  joins: number;
  activated: number;
  survivedMidpoint: number;
  completed: number;
  repeated: number;

  activationRate: number;
  midpointSurvival: number;
  completionRate: number;
  repeatRate: number;

  /** Distribution, not just the mean. A median of 70% in a tight
   *  cluster means "target ~30% too high, lower it". The same median
   *  split bimodally means "the target is fine, it's mis-targeted at
   *  a segment that can't do it." Same number, opposite fix — which
   *  is why the operator screen shows the histogram. */
  medianPctOfTarget: number;
  pctOfTargetHistogram: number[]; // 10 buckets, 0–100%+

  overshootParticipantRate: number;
  tiersObserved: number;
  weekInstances: number;
};

export function healthScore(f: Funnel): number {
  return (
    HEALTH_WEIGHTS.repeatRate * f.repeatRate +
    HEALTH_WEIGHTS.activationRate * f.activationRate +
    HEALTH_WEIGHTS.midpointSurvival * f.midpointSurvival +
    HEALTH_WEIGHTS.completionRate * scoreCompletion(f.completionRate)
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** The decision policy. Order matters: safety first, then the kill
 *  rule, then the diagnostics that suggest a fix. */
export function verdict(f: Funnel): HealthVerdict {
  const score = healthScore(f);

  // 1. Safety outranks everything, including a good score.
  if (f.overshootParticipantRate >= GUARDRAIL.overshootParticipantRate) {
    return {
      state: "review",
      reason: `${pct(f.overshootParticipantRate)} of participants are exceeding target by ${GUARDRAIL.overshootMultiple}× or more`,
      action:
        "Review for overexertion risk. Consider lowering the ceiling or adding explicit rest guidance.",
      score,
    };
  }

  // 2. Not enough evidence to judge yet.
  if (f.joins < KILL.minJoins) {
    return {
      state: "keep",
      reason: `only ${f.joins} joins — below the ${KILL.minJoins} needed to judge`,
      action: "Leave running until it has enough participants to read.",
      score,
    };
  }

  // 3. The kill rule, with all four clauses.
  if (f.activationRate < KILL.activationRate) {
    const spread =
      f.tiersObserved >= KILL.minCityTiers &&
      f.weekInstances >= KILL.minWeekInstances;
    if (spread) {
      return {
        state: "retire",
        reason: `activation ${pct(f.activationRate)} (n=${f.joins}) across ${f.tiersObserved} city tiers and ${f.weekInstances} weeks — people joined and could not start`,
        action:
          "Retire the archetype. This is not a target problem; the concept does not work.",
        score,
      };
    }
    return {
      state: "tune",
      reason: `activation ${pct(f.activationRate)} but only seen in ${f.tiersObserved} tier(s) / ${f.weekInstances} week(s)`,
      action:
        "Low activation, but not yet proven beyond one segment. Check targeting before retiring.",
      score,
    };
  }

  // 4. Goodhart guardrail — a suspiciously good challenge.
  if (
    f.activationRate >= GUARDRAIL.tooEasyActivation &&
    f.completionRate >= GUARDRAIL.tooEasyCompletion
  ) {
    return {
      state: "tune",
      reason: `activation ${pct(f.activationRate)} and completion ${pct(f.completionRate)} — almost nobody is being stretched`,
      action:
        "Raise the target band. This is too easy to build a habit worth having.",
      score,
    };
  }

  // 5. Diagnostics — what to fix, in order of what the data says.
  if (f.completionRate < COMPLETION_SWEET_SPOT.min && f.medianPctOfTarget >= 0.6) {
    return {
      state: "tune",
      reason: `completion ${pct(f.completionRate)} but median effort ${pct(f.medianPctOfTarget)} — people are trying and just missing`,
      action: `Lower the daily target roughly ${Math.round((1 - f.medianPctOfTarget) * 100)}%. The concept is working.`,
      score,
    };
  }

  if (f.midpointSurvival < 0.4) {
    return {
      state: "tune",
      reason: `only ${pct(f.midpointSurvival)} still active at the halfway mark`,
      action: "Shorten the duration — people are starting but not lasting.",
      score,
    };
  }

  if (f.repeatRate >= 0.6 && f.activationRate >= 0.6) {
    return {
      state: "promote",
      reason: `repeat rate ${pct(f.repeatRate)} — participants come back for another challenge`,
      action: "Promote. This is building the habit the product is betting on.",
      score,
    };
  }

  return {
    state: "keep",
    reason: `nothing is broken — activation ${pct(f.activationRate)}, repeat ${pct(f.repeatRate)}`,
    action: "Leave it alone.",
    score,
  };
}

export type ArchetypeKeyParts = {
  mechanic: MechanicId;
  metric: MetricId;
  difficulty: Difficulty;
};

export function parseArchetype(key: string): ArchetypeKeyParts {
  const [mechanic, metric, difficulty] = key.split(":");
  return {
    mechanic: mechanic as MechanicId,
    metric: metric as MetricId,
    difficulty: difficulty as Difficulty,
  };
}
