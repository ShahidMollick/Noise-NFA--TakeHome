import type { ChallengeContext } from "./context";
import {
  MECHANIC_BY_ID,
  contextDifficultyTilt,
  contextMechanicBoost,
  contextMetricPenalty,
  eligibleMechanics,
  type Mechanic,
} from "./mechanics";
import {
  METRIC_META,
  REQUIRED_DAY_FRACTION,
  computeTarget,
  validate,
} from "./policy";
import { hashString, makeRng, weightedPick } from "./rng";
import type {
  CompletionRule,
  ConstraintFlag,
  Difficulty,
  MechanicId,
  MetricId,
  Skeleton,
} from "./types";

/* ════════════════════════════════════════════════════════════════
   SLATE COMPOSER

   Produces N complete skeletons for a (city, week). Every field is
   determined here. The LLM is handed the finished skeleton and asked
   only for a name and a pitch — delete the LLM and this still emits
   valid, safe, trackable challenges.
   ════════════════════════════════════════════════════════════════ */

const DIFFICULTIES: Difficulty[] = ["easy", "moderate", "hard"];

/* ────────────────────────────────────────────────────────────────
   DURATION — whole weeks, not a random integer.

   This used to be intBetween(min, max), which is how a slate ended up
   offering a 6-day challenge next to a 17-day one. Both are perfectly
   safe and neither is explicable: a reader asked to choose between
   them has to work out whether the 17 means something, and it doesn't.
   Arbitrary numbers read as machine output, and this is the one screen
   where the machine should be invisible.

   Whole weeks also make the rules truer. Rest allowances, ramp weeks
   and the n-of-m fractions are all computed per seven days, so a
   17-day window silently ends on a part-week where the last ramp step
   applies to three days.
   ──────────────────────────────────────────────────────────────── */
const CANONICAL_DURATIONS = [7, 14, 21, 28];

function canonicalDurations(mechanic: Mechanic): number[] {
  const inRange = CANONICAL_DURATIONS.filter(
    (d) => d >= mechanic.minDuration && d <= mechanic.maxDuration,
  );
  if (inRange.length > 0) return inRange;
  /* A mechanic whose window admits no whole week (none today) still has
     to produce something legal, so clamp the shortest canonical into
     its range rather than falling back to an arbitrary integer. */
  return [
    Math.min(Math.max(CANONICAL_DURATIONS[0], mechanic.minDuration), mechanic.maxDuration),
  ];
}

/** A week is a short commitment; a fortnight or more is a long one.
 *  Used to make sure a slate offers both. */
const SHORT_MAX = 7;

export function archetypeKey(
  mechanic: MechanicId,
  metric: MetricId,
  difficulty: Difficulty,
): string {
  return `${mechanic}:${metric}:${difficulty}`;
}

type Candidate = {
  mechanic: Mechanic;
  metric: MetricId;
  difficulty: Difficulty;
  key: string;
};

function enumerateCandidates(ctx: ChallengeContext): Candidate[] {
  const { eligible } = eligibleMechanics(ctx);
  const out: Candidate[] = [];
  for (const mechanic of eligible) {
    for (const metric of mechanic.validMetrics) {
      for (const difficulty of DIFFICULTIES) {
        // The comeback mechanic is a gentle re-entry by definition;
        // a "hard comeback" is a contradiction, so it is not
        // enumerated rather than being filtered later.
        if (mechanic.id === "comeback_reset" && difficulty !== "easy") continue;
        out.push({
          mechanic,
          metric,
          difficulty,
          key: archetypeKey(mechanic.id, metric, difficulty),
        });
      }
    }
  }
  return out;
}

/* Difficulty is expressed through how many days the rule demands,
   not only through the target size. This is what makes an "easy"
   and a "hard" sleep challenge genuinely different despite both
   using the same clinical 7–9h window — without it they would be
   byte-identical challenges wearing different labels. */
function requiredDaysFor(
  durationDays: number,
  metric: MetricId,
  difficulty: Difficulty,
): number {
  const meta = METRIC_META[metric];
  let fraction = REQUIRED_DAY_FRACTION[difficulty];

  // Recovery cap: metrics where every active day is a training load
  // may never be demanded more than N days a week.
  if (meta.maxWeeklyActiveDays) {
    fraction = Math.min(fraction, meta.maxWeeklyActiveDays / 7);
  }

  return Math.max(
    1,
    Math.min(durationDays - 1, Math.round(durationDays * fraction)),
  );
}

/* One sentence shape for every "some days out of these days" rule.
   There used to be two — "any N days out of M. You pick which." for a
   cumulative total, and "N of M days. You can miss K." for everything
   else — describing scoring that is identical in both cases. On a
   four-card slate a reader saw both phrasings side by side and had to
   work out whether they were being offered two different deals.

   The split also hid a tell: the "you can miss K" form was quietly
   avoided wherever K got large, because "you can miss 9" reads as an
   admission rather than a feature. Saying both halves every time —
   what you have to hit, and how much room that leaves — keeps the
   forgiveness legible without the copy having to duck.

   ORDER MATTERS, and the first version had it backwards. "3 days can
   slide" is the last thing read before the join button, so the deal
   ended on permission to skip — an invitation to plan around the
   misses before day one. Both halves still get said; the commitment
   goes first and the slack is framed as something the rule was BUILT
   with, not something the reader is being let off with. */
function nOfMSentence(required: number, durationDays: number): string {
  const spare = durationDays - required;
  return spare > 0
    ? `Hit your goal on ${required} of the ${durationDays} days — any ${required} you like. ${spare} off day${spare === 1 ? "" : "s"} built in.`
    : `Hit your goal on all ${durationDays} days.`;
}

export function buildCompletionRule(
  mechanic: Mechanic,
  durationDays: number,
  metric: MetricId,
  difficulty: Difficulty,
): CompletionRule {
  const restDays = mechanic.restDaysAllowed(durationDays);
  const required = requiredDaysFor(durationDays, metric, difficulty);

  switch (mechanic.completionKind) {
    /* Every sentence here is read by a person deciding whether to
       join, so they are written for that person: second person, short
       words, the actual numbers in the sentence. "Bank the equivalent
       of 10 days at your daily goal" is precise and unreadable. */
    case "cumulative_total": {
      return {
        kind: "cumulative_total",
        requiredDays: required,
        restDaysAllowed: restDays,
        humanReadable: nOfMSentence(required, durationDays),
      };
    }
    case "team_pooled": {
      return {
        kind: "team_pooled",
        requiredDays: required,
        restDaysAllowed: restDays,
        /* NOTE: this used to read "your team hits the pooled goal —
           a quiet day for you is covered by the group". There is no
           team: no group model, no invites, no pooling anywhere in the
           codebase, and scoring is identical to a solo n_of_m. The copy
           was promising a feature that does not exist, which a
           participant would only discover after joining. Until groups
           are actually built, this describes what really happens. */
        humanReadable: nOfMSentence(required, durationDays),
      };
    }
    case "longest_streak": {
      // A streak is consecutive days, not a tally. Freezes absorb a
      // miss without ending the chain — the Duolingo insight, and the
      // reason one bad day doesn't end the relationship.
      const streak = Math.max(
        2,
        Math.min(durationDays - restDays, required),
      );
      return {
        kind: "longest_streak",
        requiredStreak: streak,
        restDaysAllowed: restDays,
        humanReadable: `Hit your goal ${streak} days in a row, within ${durationDays} days. Miss one and you have ${restDays} skip${restDays === 1 ? "" : "s"} to save your streak.`,
      };
    }
    case "n_of_m_days": {
      const isProgression = mechanic.id === "progression";
      return {
        kind: "n_of_m_days",
        requiredDays: required,
        restDaysAllowed: restDays,
        // A bounded weekly step-up, so "progression" actually progresses.
        weeklyRampPct: isProgression ? 0.05 : undefined,
        humanReadable: isProgression
          ? `${nOfMSentence(required, durationDays)} The goal itself goes up 5% each week.`
          : nOfMSentence(required, durationDays),
      };
    }
  }
}

export type SlateTrace = {
  contextSummary: string;
  candidatesConsidered: number;
  rejectedMechanics: { id: MechanicId; reason: string }[];
  excludedForNovelty: string[];
  excludedForHealth: string[];
  picked: { key: string; weight: number }[];
};

export type BuildSlateOptions = {
  slateSize?: number;
  /** Archetype keys used in recent weeks for this context. Excluded
   *  so a different week yields a genuinely different slate. */
  recentArchetypes?: Set<string>;
  /** Population-level health weights from Part 3. Archetypes that
   *  repeatedly fail activation are demoted toward zero; this is the
   *  closed loop that makes the generator improve without a human. */
  healthWeights?: Record<string, number>;
  /** Archetypes retired by the kill rule. Hard-excluded. */
  retiredArchetypes?: Set<string>;
  constraints?: ConstraintFlag[];
};

const RETIRED_WEIGHT_FLOOR = 0.05;

export function buildSlate(
  ctx: ChallengeContext,
  weekSeed: number,
  opts: BuildSlateOptions = {},
): { skeletons: Skeleton[]; trace: SlateTrace } {
  const {
    slateSize = 4,
    recentArchetypes = new Set<string>(),
    healthWeights = {},
    retiredArchetypes = new Set<string>(),
    constraints = [],
  } = opts;

  const seed = hashString(`${ctx.contextKey}:${weekSeed}`);
  const rng = makeRng(seed);

  const { rejected } = eligibleMechanics(ctx);
  let candidates = enumerateCandidates(ctx);
  const candidatesConsidered = candidates.length;

  const excludedForHealth: string[] = [];
  candidates = candidates.filter((c) => {
    if (retiredArchetypes.has(c.key)) {
      excludedForHealth.push(c.key);
      return false;
    }
    if ((healthWeights[c.key] ?? 1) < RETIRED_WEIGHT_FLOOR) {
      excludedForHealth.push(c.key);
      return false;
    }
    return true;
  });

  /* Novelty: drop archetypes used recently in this context. If that
     would leave too few options, relax rather than fail — a smaller
     exclusion set beats an empty slate. */
  const excludedForNovelty: string[] = [];
  const novel = candidates.filter((c) => {
    if (recentArchetypes.has(c.key)) {
      excludedForNovelty.push(c.key);
      return false;
    }
    return true;
  });
  if (novel.length >= slateSize) candidates = novel;

  const picked: { key: string; weight: number }[] = [];
  const skeletons: Skeleton[] = [];
  const usedMechanics = new Set<MechanicId>();
  const usedMetrics = new Set<MetricId>();
  const usedDifficulties = new Set<Difficulty>();

  const pool = [...candidates];

  let shortCount = 0;
  let longCount = 0;

  while (skeletons.length < slateSize && pool.length > 0) {
    const weightOf = (c: Candidate) => {
      let w = healthWeights[c.key] ?? 1;
      w *= contextMetricPenalty(ctx, c.metric);
      w *= contextMechanicBoost(ctx, c.mechanic.id);
      w *= contextDifficultyTilt(ctx, c.metric, c.difficulty);
      // Spread the slate: penalise repeating a mechanic already used in
      // this slate rather than forbidding it, so a narrow context can
      // still fill four slots. Metric repetition is handled harder,
      // below — it is the axis the reader actually shops on.
      if (usedMechanics.has(c.mechanic.id)) w *= 0.25;
      if (usedMetrics.has(c.metric)) w *= 0.35;
      /* Difficulty was the one axis the spread ignored, and it is the
         axis the reader actually feels. A slate could come back as
         three easy challenges plus one hard, which on screen is the
         same daily ask — "12% more than usual" — printed three times,
         under three different names. The cards then differ only in
         duration, and there is nothing to choose between them. */
      if (usedDifficulties.has(c.difficulty)) w *= 0.4;
      return w;
    };

    /* ── THE CALENDAR GETS THE FIRST SLOT ──────────────────────────
       A mechanic with `requiresCalendarEvent` is one that does not
       exist most weeks. comeback_reset is unlocked only by Diwali or
       the new year, and it is the entire answer to "everyone has
       overindulged and wants a reset" — so leaving it to a weighted
       draw meant it appeared in 7 of 20 post-Diwali slates. The one
       week it is FOR, it was a coin flip.

       So when the trigger fires it takes the first slot, once. After
       that it is an ordinary candidate like any other, and the
       diversity rules below stop it from taking a second. */
    const calendarFirst =
      skeletons.length === 0
        ? pool.filter((c) => c.mechanic.requiresCalendarEvent)
        : [];

    /* ── PURPOSE DIVERSITY, as a rule rather than a preference ─────
       A weight penalty was not enough. The shipped Mumbai slate came
       back as three step challenges under three weather-themed names,
       because 0.35 × a strong health weight still beats a weak
       candidate on a fresh metric — and on screen those three cards
       are the same sentence ("x% more steps than usual") printed
       three times.

       The metric IS the purpose the reader shops on, so while a
       card with an unused purpose exists, one gets drawn. This can
       only bind when purposes run out, which needs a slate larger
       than the five metrics.

       Mechanic is the second hard preference, not a third weight.
       Making the metric rule hard freed the mechanic to repeat, and a
       slate promptly came back with two streak cards — different
       purposes, but an identical "Good if…" line, which is the same
       indistinguishability wearing a different hat. Preference order
       is therefore: fresh purpose AND fresh mechanic, then fresh
       purpose, then whatever is left. */
    const freshBoth = pool.filter(
      (c) => !usedMetrics.has(c.metric) && !usedMechanics.has(c.mechanic.id),
    );
    const freshPurpose = pool.filter((c) => !usedMetrics.has(c.metric));
    const drawFrom =
      calendarFirst.length > 0
        ? calendarFirst
        : freshBoth.length > 0
          ? freshBoth
          : freshPurpose.length > 0
            ? freshPurpose
            : pool;

    const chosen = weightedPick(rng, drawFrom, weightOf);
    pool.splice(pool.indexOf(chosen), 1);

    const { mechanic, metric, difficulty } = chosen;

    /* ── COMMITMENT MIX ────────────────────────────────────────────
       Duration is the one axis a reader uses to answer "how much of
       my life am I signing over?", so a slate of four fortnights
       offers no answer. Bias toward whichever end the slate is still
       missing; where a mechanic only admits one length, this is a
       no-op and the mechanic wins. */
    const durationOptions = canonicalDurations(mechanic);
    const wantShort = shortCount === 0 && longCount > 0;
    const wantLong = longCount === 0 && shortCount > 0;
    const durationDays = weightedPick(rng, durationOptions, (d) => {
      if (wantShort) return d <= SHORT_MAX ? 4 : 1;
      if (wantLong) return d > SHORT_MAX ? 4 : 1;
      return 1;
    });
    const target = computeTarget(metric, difficulty, constraints);
    const completionRule = buildCompletionRule(
      mechanic,
      durationDays,
      metric,
      difficulty,
    );

    const skeleton: Skeleton = {
      mechanic: mechanic.id,
      metric,
      durationDays,
      target,
      completionRule,
      difficulty,
      contextKey: ctx.contextKey,
      archetypeKey: chosen.key,
      weekSeed,
      origin: "generated",
    };

    /* The gate runs on every skeleton before it can join the slate.
       A rejection here is a bug in the composer, not a user-facing
       error — so it is dropped and logged rather than surfaced. */
    const check = validate(skeleton, constraints);
    if (!check.ok) {
      excludedForHealth.push(`${chosen.key} (policy: ${check.violations[0]})`);
      continue;
    }

    usedMechanics.add(mechanic.id);
    usedMetrics.add(metric);
    usedDifficulties.add(difficulty);
    if (durationDays <= SHORT_MAX) shortCount++;
    else longCount++;
    picked.push({ key: chosen.key, weight: weightOf(chosen) });
    skeletons.push(skeleton);
  }

  return {
    skeletons,
    trace: {
      contextSummary: ctx.summary,
      candidatesConsidered,
      rejectedMechanics: rejected,
      excludedForNovelty,
      excludedForHealth,
      picked,
    },
  };
}
