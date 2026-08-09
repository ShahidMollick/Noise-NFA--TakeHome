import {
  type ActivityLevel,
  type Challenge,
  type CompletionRule,
  type ConstraintFlag,
  type Difficulty,
  type MetricId,
  type Skeleton,
  type TargetSpec,
} from "./types";

/* ════════════════════════════════════════════════════════════════
   THE POLICY LAYER

   Every challenge — generated, user-authored, or LLM-dressed —
   passes through validate() before it can be persisted or shown.
   The LLM never reaches these numbers: it receives a completed
   skeleton and writes only a name and a pitch.

   Every constant here is named and commented rather than inlined,
   because these are product judgments that should be arguable in
   review, not magic numbers buried in a function.
   ════════════════════════════════════════════════════════════════ */

export type MetricMeta = {
  unit: string;
  label: string;
  /** The metric, said the way a person would say it — what they are
   *  trying to change, not what the device records.
   *
   *  This is the card's top line, and it is deliberately a RENAME of
   *  the metric rather than a new axis: there are exactly five
   *  purposes because there are exactly five things a phone can see.
   *  A sixth purpose would be a promise nothing could measure, which
   *  is the failure the metric enum exists to make unrepresentable. */
  purpose: string;
  /** Does the device log this without the user intending to?
   *  Drives the activation qualifying floor — see activation.ts. */
  passive: boolean;
  /** Multiple of the user's ambient median that counts as real
   *  intent. Only meaningful when passive. */
  ambientFactor: number;
  /** Population fallback for that median, used ONLY before we have
   *  observed the participant's own.
   *
   *  Without this the qualifying floor silently switches off for
   *  everybody's first days — and since the 48h activation window sits
   *  inside the 3-day baseline window, that is precisely when
   *  activation is measured. Every step challenge would report ~100%
   *  activation: the exact failure the ambient factor exists to
   *  prevent, reintroduced through the back door. A rough prior is far
   *  better than no check at all. */
  populationAmbient?: number;
  /** Hard bounds on any target for this metric, per day. */
  safeFloor: number;
  safeCeiling: number;
  /** Relative targets are the default. Metrics that cannot be
   *  meaningfully expressed as a delta declare it here. */
  targetStyle: "relative" | "absolute" | "window";
  /** Minimum contiguous bout that counts, where scattered
   *  accumulation would be gameable or clinically meaningless. */
  minBoutMinutes?: number;
  /** Upper bound on how many days per week may require this metric.
   *  Enforces recovery for metrics where every active day is a
   *  training load rather than ambient movement. */
  maxWeeklyActiveDays?: number;
};

/** How strict a completion rule is, by difficulty. This is where
 *  difficulty lives for metrics whose target is a fixed clinical
 *  window (sleep) or a binary (workouts) and therefore cannot be
 *  scaled — without it, "easy sleep" and "hard sleep" would be the
 *  identical challenge. */
export const REQUIRED_DAY_FRACTION: Record<Difficulty, number> = {
  easy: 0.5,
  moderate: 0.65,
  hard: 0.8,
};

export const METRIC_META: Record<MetricId, MetricMeta> = {
  steps: {
    unit: "steps",
    label: "Steps",
    purpose: "Move more",
    // A phone counts steps whether or not you joined anything.
    // Walking to the bus is ~800 steps. Without an ambient factor,
    // activation for step challenges would read ~100% and mean nothing.
    passive: true,
    ambientFactor: 1.3,
    // Incidental daily walking for a mostly-sedentary adult — commute,
    // office, errands. Deliberately conservative: too high and a real
    // attempt gets scored as a miss.
    populationAmbient: 3000,
    safeFloor: 2000,
    safeCeiling: 12000,
    targetStyle: "relative",
  },
  active_minutes: {
    unit: "min",
    label: "Active minutes",
    purpose: "Push a bit harder",
    passive: true,
    ambientFactor: 1.2,
    // What a phone credits as "active" on a day with no intent.
    populationAmbient: 12,
    // WHO guidance is ~150 moderate minutes/week (~22/day). A daily
    // ceiling of 60 is generous headroom without rewarding grind.
    safeFloor: 10,
    safeCeiling: 60,
    targetStyle: "relative",
    minBoutMinutes: 10,
  },
  workouts_logged: {
    unit: "workouts",
    label: "Workouts logged",
    purpose: "Train regularly",
    // Explicit user action — no ambient noise to filter.
    passive: false,
    ambientFactor: 1,
    // BINARY BY DAY. You either logged a workout that day or you
    // did not. Every bound here is per-day, so a daily ceiling of 1
    // is not a typo — training volume is expressed through how many
    // DAYS are required (see maxWeeklyActiveDays), never by asking
    // for multiple workouts in one day.
    safeFloor: 1,
    safeCeiling: 1,
    targetStyle: "absolute",
    // Guarantees at least two rest days a week.
    maxWeeklyActiveDays: 5,
  },
  sleep_hours: {
    unit: "hrs",
    label: "Sleep",
    purpose: "Sleep better",
    // Trackers log sleep automatically. "Sleep data exists" is not
    // a behaviour change, so activation must mean hitting the window.
    passive: true,
    ambientFactor: 1,
    safeFloor: 6,
    safeCeiling: 9.5,
    // A clinical range, not a number to maximise. More is not better.
    targetStyle: "window",
  },
  streak_days: {
    unit: "days",
    label: "Streak",
    purpose: "Just be consistent",
    passive: false,
    ambientFactor: 1,
    safeFloor: 1,
    safeCeiling: 30,
    targetStyle: "absolute",
  },
};

/* ────────────────────────────────────────────────────────────────
   THE DECLARED BASELINE

   What one of the three onboarding answers is worth, per metric. Only
   the relative metrics need one — a clinical window and a binary have
   a number already.

   These are deliberately CONSERVATIVE. The declared level is a guess
   the participant makes about themselves before any measurement, and
   the failure modes are not symmetric: a guess that is too low sets a
   target slightly below what someone can do, which is a mild
   disappointment they will beat. A guess that is too high sets a
   target they miss on day one, which is how a person concludes the
   app is not for them and never returns. So each figure sits at the
   low end of its band.

   populationAmbient is the matching figure for someone who has told
   us nothing, and "low" is pinned to it on purpose: the least active
   answer should land exactly where the no-information prior already
   sits, so declaring makes a target more personal but never less
   safe. */
const DECLARED_BASELINE: Partial<
  Record<MetricId, Record<ActivityLevel, number>>
> = {
  // Incidental walking only, through to a genuinely active day. The
  // top band stays well under the 12,000 safe ceiling so that even a
  // +20% hard challenge for the fittest declared level lands inside it.
  steps: { low: 3000, moderate: 6000, high: 9000 },
  // WHO guidance is ~150 moderate minutes a week, about 22 a day —
  // which is what "moderate" means here, quite literally.
  active_minutes: { low: 12, moderate: 22, high: 35 },
};

/** The starting number a declared activity level is worth, or null
 *  where the metric does not use a baseline at all. */
export function declaredBaseline(
  metric: MetricId,
  level: ActivityLevel | null,
): number | null {
  if (!level) return null;
  return DECLARED_BASELINE[metric]?.[level] ?? null;
}

/** Bounded ramp. The single most important safety number here:
 *  no challenge may ask for more than a 20% increment over what
 *  the participant already does, at any difficulty. */
export const MAX_RAMP_PCT = 0.2;

/* 8% used to sit at `easy`, and it was too small to be a challenge.
   Day-to-day variance in steps or active minutes is routinely 30–50%,
   so an 8% ask lands inside the noise: a participant clears it or
   misses it for reasons that have nothing to do with having joined.
   The preview screen made this impossible to ignore — it works the
   number through honestly and arrived at "a normal day of 15 min
   becomes about 16", which reads as a rounding error rather than an
   ask. 12% is the smallest step that survives being said out loud.

   Declared health constraints still clamp this back to 8% or 5% via
   CONSTRAINT_CAPS, which is the one case where imperceptible is the
   correct answer. */
export const RAMP_BY_DIFFICULTY: Record<Difficulty, number> = {
  easy: 0.12,
  moderate: 0.15,
  hard: 0.2,
};

/** Declared constraints cap difficulty and ramp regardless of what
 *  the generator picked or the user asked for. Caps compose by
 *  taking the strictest value across all declared flags. */
export const CONSTRAINT_CAPS: Record<
  ConstraintFlag,
  { maxRampPct: number; maxDifficulty: Difficulty; blockedMechanics: string[] }
> = {
  injury_recovering: {
    maxRampPct: 0.08,
    maxDifficulty: "easy",
    blockedMechanics: ["progression", "head_to_head"],
  },
  pregnant_postpartum: {
    maxRampPct: 0.05,
    maxDifficulty: "easy",
    // Competitive pressure is inappropriate here; so is a ramp.
    blockedMechanics: ["progression", "head_to_head", "streak"],
  },
  cardiac_or_bp: {
    maxRampPct: 0.05,
    maxDifficulty: "easy",
    blockedMechanics: ["progression", "head_to_head"],
  },
};

const DIFFICULTY_ORDER: Difficulty[] = ["easy", "moderate", "hard"];

export function strictestDifficulty(a: Difficulty, b: Difficulty): Difficulty {
  return DIFFICULTY_ORDER.indexOf(a) <= DIFFICULTY_ORDER.indexOf(b) ? a : b;
}

/** Resolve the effective caps for a set of declared constraints. */
export function capsFor(flags: ConstraintFlag[]) {
  return flags.reduce(
    (acc, f) => {
      const c = CONSTRAINT_CAPS[f];
      return {
        maxRampPct: Math.min(acc.maxRampPct, c.maxRampPct),
        maxDifficulty: strictestDifficulty(acc.maxDifficulty, c.maxDifficulty),
        blockedMechanics: [...acc.blockedMechanics, ...c.blockedMechanics],
      };
    },
    {
      maxRampPct: MAX_RAMP_PCT,
      maxDifficulty: "hard" as Difficulty,
      blockedMechanics: [] as string[],
    },
  );
}

/* ────────────────────────────────────────────────────────────────
   TARGET COMPUTATION — arithmetic, never inference.
   ──────────────────────────────────────────────────────────────── */

export function computeTarget(
  metric: MetricId,
  difficulty: Difficulty,
  constraints: ConstraintFlag[] = [],
): TargetSpec {
  const meta = METRIC_META[metric];
  const caps = capsFor(constraints);

  if (meta.targetStyle === "window") {
    // Clinical range. Not scaled by difficulty — you do not make
    // sleep "hard" by demanding more of it.
    return { kind: "window", min: 7, max: 9 };
  }

  if (meta.targetStyle === "absolute") {
    const byDifficulty: Record<Difficulty, number> = {
      easy: meta.safeFloor,
      moderate: Math.min(meta.safeFloor + 1, meta.safeCeiling),
      hard: Math.min(meta.safeFloor + 2, meta.safeCeiling),
    };
    const capped =
      DIFFICULTY_ORDER.indexOf(difficulty) >
      DIFFICULTY_ORDER.indexOf(caps.maxDifficulty)
        ? byDifficulty[caps.maxDifficulty]
        : byDifficulty[difficulty];
    return { kind: "absolute", value: capped };
  }

  const requested = RAMP_BY_DIFFICULTY[difficulty];
  const deltaPct = Math.min(requested, caps.maxRampPct, MAX_RAMP_PCT);

  return {
    kind: "relative_to_baseline",
    deltaPct,
    floor: meta.safeFloor,
    ceiling: meta.safeCeiling,
    baselineDays: 3,
  };
}

/** Resolve a relative target into a concrete daily number once a
 *  baseline is observed. Clamped at both ends — this is the last
 *  line of defence before a number is shown to a human. */
export function resolveDailyTarget(
  target: TargetSpec,
  metric: MetricId,
  observedBaseline: number | null,
): { value: number; isProvisional: boolean } {
  const meta = METRIC_META[metric];

  switch (target.kind) {
    case "absolute":
      return { value: target.value, isProvisional: false };
    case "window":
      return { value: target.min, isProvisional: false };
    case "relative_to_baseline": {
      if (observedBaseline === null) {
        // No baseline yet — days 1..baselineDays run at the floor.
        // Deliberately the safe end: an under-set target is a mild
        // disappointment, an over-set one is an injury risk.
        return { value: target.floor, isProvisional: true };
      }
      const raw = observedBaseline * (1 + target.deltaPct);
      const clamped = Math.min(Math.max(raw, target.floor), target.ceiling);
      return { value: Math.round(clamped), isProvisional: false };
    }
  }
}

/* ────────────────────────────────────────────────────────────────
   THE DAY-WISE TARGET

   resolveDailyTarget answers "what does this challenge ask of you?".
   This answers "what does it ask of you on day 9?", which is a
   different question the moment a mechanic ramps.

   `weeklyRampPct` was previously written onto every progression
   skeleton and then read by nobody — so the one mechanic whose whole
   premise is "a little more each week" was flat in practice, and the
   simulated outcomes behind the operator dashboard were scoring a
   ramp that never happened.

   The ramp compounds weekly and is then hard-capped at MAX_RAMP_PCT
   over the participant's own baseline. That cap is the point: an
   uncapped compounding ramp is the classic route from a well-meaning
   challenge to an injury, and week 4 of +5%/week would otherwise sit
   at +40% over baseline — double what any challenge here may ask.
   ──────────────────────────────────────────────────────────────── */

export type DailyTarget = {
  value: number;
  /** No baseline observed yet — the challenge is still measuring it. */
  isProvisional: boolean;
  /** 0-indexed week within the challenge. */
  rampWeek: number;
  /** True once the compounding ramp has hit the safety ceiling and
   *  stopped climbing. Surfaced to the participant so a plateau reads
   *  as a deliberate cap rather than a bug. */
  rampCapped: boolean;
};

export function targetForDay(
  c: Pick<Challenge, "target" | "metric" | "completionRule">,
  dayIndex: number,
  observedBaseline: number | null,
): DailyTarget {
  const base = resolveDailyTarget(c.target, c.metric, observedBaseline);
  const ramp = c.completionRule.weeklyRampPct;
  const rampWeek = Math.max(0, Math.floor(dayIndex / 7));

  /* Only a relative target can ramp. A clinical window (sleep) is not
     a number to climb, and a binary (workouts logged) ramps through
     how many DAYS are required, never through the daily figure. */
  if (
    !ramp ||
    c.target.kind !== "relative_to_baseline" ||
    rampWeek === 0 ||
    observedBaseline === null
  ) {
    return { ...base, rampWeek, rampCapped: false };
  }

  const compounded = (1 + c.target.deltaPct) * (1 + ramp) ** rampWeek - 1;
  const effectiveDelta = Math.min(compounded, MAX_RAMP_PCT);
  const raw = observedBaseline * (1 + effectiveDelta);
  const clamped = Math.min(
    Math.max(raw, c.target.floor),
    Math.min(c.target.ceiling, METRIC_META[c.metric].safeCeiling),
  );

  return {
    value: Math.round(clamped),
    isProvisional: false,
    rampWeek,
    rampCapped: compounded > MAX_RAMP_PCT,
  };
}

/** Human-readable ramp schedule, for the participant view. Shows what
 *  the challenge will ask of them in each week rather than surprising
 *  them with a bigger number on day 8. */
export function rampSchedule(
  c: Pick<Challenge, "target" | "metric" | "completionRule" | "durationDays">,
  observedBaseline: number | null,
): { week: number; value: number; capped: boolean }[] {
  const weeks = Math.ceil(c.durationDays / 7);
  return Array.from({ length: weeks }, (_, w) => {
    const t = targetForDay(c, w * 7, observedBaseline);
    return { week: w, value: t.value, capped: t.rampCapped };
  });
}

/** Does this completion rule vary the daily ask over time? Used by the
 *  UI to decide whether showing a schedule is meaningful at all. */
export function hasRamp(rule: CompletionRule): boolean {
  return Boolean(rule.weeklyRampPct && rule.weeklyRampPct > 0);
}

/* ────────────────────────────────────────────────────────────────
   THE GATE
   ──────────────────────────────────────────────────────────────── */

export type ValidationResult =
  | { ok: true }
  | { ok: false; violations: string[] };

export function validate(
  c: Challenge | (Skeleton & Partial<Pick<Challenge, "name" | "pitch">>),
  constraints: ConstraintFlag[] = [],
): ValidationResult {
  const violations: string[] = [];
  const meta = METRIC_META[c.metric];
  const caps = capsFor(constraints);

  /* TRACKABLE — the metric enum already makes an untrackable metric
     unrepresentable. Nutrition, weight, and mood cannot be named by
     any caller, which is why there is no "reject crash diet" branch
     here: the crash diet has no way to be expressed. This check
     catches only a corrupted or hand-edited record. */
  if (!meta) {
    violations.push(`untrackable metric: ${String(c.metric)}`);
    return { ok: false, violations };
  }

  /* SAFE — bounded ramp */
  if (c.target.kind === "relative_to_baseline") {
    if (c.target.deltaPct > MAX_RAMP_PCT) {
      violations.push(
        `ramp ${(c.target.deltaPct * 100).toFixed(0)}% exceeds the ${(MAX_RAMP_PCT * 100).toFixed(0)}% ceiling`,
      );
    }
    if (c.target.deltaPct > caps.maxRampPct) {
      violations.push(
        `ramp ${(c.target.deltaPct * 100).toFixed(0)}% exceeds the declared-constraint cap of ${(caps.maxRampPct * 100).toFixed(0)}%`,
      );
    }
    if (c.target.ceiling > meta.safeCeiling) {
      violations.push(
        `ceiling ${c.target.ceiling} exceeds safe maximum ${meta.safeCeiling} ${meta.unit}`,
      );
    }
    if (c.target.floor < meta.safeFloor) {
      violations.push(`floor ${c.target.floor} below safe minimum`);
    }
  }

  if (c.target.kind === "absolute" && c.target.value > meta.safeCeiling) {
    violations.push(
      `target ${c.target.value} exceeds safe maximum ${meta.safeCeiling} ${meta.unit}`,
    );
  }

  if (c.target.kind === "window") {
    if (c.target.min < meta.safeFloor || c.target.max > meta.safeCeiling) {
      violations.push(`window falls outside the safe clinical range`);
    }
  }

  /* PROGRESSIVE — anything longer than a week needs recovery built in */
  if (
    c.durationDays > 7 &&
    c.completionRule.restDaysAllowed === 0 &&
    c.completionRule.kind !== "cumulative_total"
  ) {
    violations.push(
      `${c.durationDays}-day challenge with no rest days — not progressive`,
    );
  }

  /* RECOVERY — metrics where every active day is a training load
     cap how many days per week may be demanded. This is the check
     that catches a rule asking for workouts nearly every day. */
  if (meta.maxWeeklyActiveDays) {
    // A consecutive-day streak on a training-load metric can never
    // satisfy a recovery cap, whatever the numbers say.
    if (c.completionRule.kind === "longest_streak") {
      violations.push(
        `a consecutive-day streak on ${meta.label.toLowerCase()} leaves no recovery days`,
      );
    }
    const days =
      c.completionRule.requiredDays ?? c.completionRule.requiredStreak;
    if (days) {
      const perWeek = (days / c.durationDays) * 7;
      if (perWeek > meta.maxWeeklyActiveDays + 0.01) {
        violations.push(
          `requires ~${perWeek.toFixed(1)} ${meta.label.toLowerCase()} days/week, above the ${meta.maxWeeklyActiveDays}/week recovery cap`,
        );
      }
    }
  }

  /* INCLUSIVE — must be completable without a perfect run */
  if (
    c.completionRule.kind === "n_of_m_days" &&
    c.durationDays > 3 &&
    (c.completionRule.requiredDays ?? c.durationDays) >= c.durationDays
  ) {
    violations.push(
      `all-or-nothing rule: requires all ${c.durationDays} days, leaves no room for a bad day`,
    );
  }
  if (
    c.completionRule.kind === "longest_streak" &&
    c.durationDays > 3 &&
    (c.completionRule.requiredStreak ?? 0) >= c.durationDays
  ) {
    violations.push(
      `streak of ${c.completionRule.requiredStreak} over ${c.durationDays} days allows no missed day`,
    );
  }

  /* Declared constraints */
  if (caps.blockedMechanics.includes(c.mechanic)) {
    violations.push(
      `mechanic "${c.mechanic}" is blocked by a declared health constraint`,
    );
  }
  if (
    DIFFICULTY_ORDER.indexOf(c.difficulty) >
    DIFFICULTY_ORDER.indexOf(caps.maxDifficulty)
  ) {
    violations.push(
      `difficulty "${c.difficulty}" exceeds the cap of "${caps.maxDifficulty}" for declared constraints`,
    );
  }

  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}
