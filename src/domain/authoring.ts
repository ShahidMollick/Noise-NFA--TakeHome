import type { ParsedIntent, RiskFlag } from "@/composer/types";
import type { ChallengeContext } from "./context";
import { MECHANIC_BY_ID } from "./mechanics";
import { computeTarget, validate } from "./policy";
import { archetypeKey, buildCompletionRule } from "./skeleton";
import type {
  ConstraintFlag,
  Difficulty,
  MechanicId,
  MetricId,
  Skeleton,
} from "./types";

/* ════════════════════════════════════════════════════════════════
   BUILD-YOUR-OWN — STAGE 2

   Stage 1 (the LLM) returned intent. This file turns intent into a
   challenge, and it is deliberately boring, deterministic code.

   The model never picks the metric, the target, or the difficulty.
   It reports what the user seemed to want; this decides what we are
   willing to build. That separation is why "lose 10kg this month,
   hardcore" cannot produce a crash-diet challenge no matter how the
   request is phrased or how the model is manipulated.
   ════════════════════════════════════════════════════════════════ */

export type AuthoringOutcome =
  | { kind: "built"; skeleton: Skeleton; reshapeNotice: string | null }
  | { kind: "refused"; reason: string; suggestion: string };

/** Explicit keyword evidence for a metric. Used both by the offline
 *  parser and as a cross-check on the LLM — see reconcileIntent. */
const METRIC_KEYWORDS: Record<
  Exclude<MetricId, "streak_days">,
  string[]
> = {
  sleep_hours: ["sleep", "bed", "bedtime", "wake up", "insomnia", "rest earlier"],
  steps: ["walk", "step", "stroll", "hike"],
  workouts_logged: [
    "workout",
    "gym",
    "train",
    "exercise",
    "yoga",
    "session",
    "pushup",
    "push-up",
    "push up",
    "squat",
    "lift",
    "run",
    "cycle",
    "swim",
  ],
  active_minutes: ["move", "active", "fit", "cardio", "energy", "sedentary"],
};

type ParsableMetric = Exclude<MetricId, "streak_days">;

/* Order matters: the most specific domain is checked first, so
   "pushups" resolves to workouts before the looser "active" words
   get a chance to match. */
const EVIDENCE_ORDER: ParsableMetric[] = [
  "workouts_logged",
  "sleep_hours",
  "steps",
  "active_minutes",
];

/* Matches at a word boundary rather than anywhere in the string.
   Plain substring matching read "10kg" as the step keyword "10k",
   and "forest" would have matched "rest". The trailing end is left
   open so "pushup" still matches "pushups". */
function mentions(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}`, "i").test(text);
}

export function metricEvidence(text: string): ParsableMetric | null {
  for (const metric of EVIDENCE_ORDER) {
    if (METRIC_KEYWORDS[metric].some((w) => mentions(text, w))) return metric;
  }
  return null;
}

/* ── LLM cross-check ──────────────────────────────────────────────
   Language models are not deterministic. In testing, the identical
   input "do 100 pushups every single day no rest days" returned
   workouts_logged on one call and sleep_hours on the next.

   So the model's answer is reconciled against cheap keyword
   evidence before anything is built:
     • if the text plainly names one domain and the model picked a
       different one with no supporting evidence, the text wins;
     • risk flags are unioned, never intersected — whichever source
       spotted a risk, we take it. More flags means more caution,
       and caution is the direction we want variance to fall in. */
export function reconcileIntent(
  llm: ParsedIntent,
  text: string,
): { intent: ParsedIntent; overrode: boolean } {
  const heuristic = parseGoalHeuristically(text);
  const evidence = metricEvidence(text);

  let primaryMetric = llm.primaryMetric;
  let overrode = false;

  const modelPickHasSupport =
    llm.primaryMetric !== null &&
    METRIC_KEYWORDS[llm.primaryMetric].some((w) => mentions(text, w));

  // Two cases where the text beats the model: it picked something
  // the words don't support, or it picked nothing while the words
  // plainly name a domain.
  if (evidence && !modelPickHasSupport && llm.primaryMetric !== evidence) {
    primaryMetric = evidence;
    overrode = true;
  }

  const riskFlags = Array.from(
    new Set([...llm.riskFlags, ...heuristic.riskFlags]),
  ).filter((f) => f !== "untrackable_outcome" || !primaryMetric);

  return {
    intent: { ...llm, primaryMetric, riskFlags },
    overrode,
  };
}

/** Keyword fallback for when no LLM is configured. Crude on purpose:
 *  it exists so build-your-own degrades instead of disappearing. */
export function parseGoalHeuristically(text: string): ParsedIntent {
  const t = text.toLowerCase();
  const has = (...words: string[]) => words.some((w) => t.includes(w));

  const riskFlags: RiskFlag[] = [];
  if (/\b\d+\s?(kg|kgs|kilos|pounds|lbs)\b/.test(t) || has("lose weight", "weight loss", "slim down"))
    riskFlags.push("rapid_weight_loss");
  if (has("diet", "fasting", "calorie", "starve", "eat less", "cut carbs"))
    riskFlags.push("calorie_restriction");
  if (has("hardcore", "extreme", "no rest", "beast", "brutal", "push through", "no days off"))
    riskFlags.push("overexertion_language");
  if (has("injur", "pain", "pregnan", "surgery", "medication", "diabet"))
    riskFlags.push("medical_territory");

  /* Single source of truth with the LLM cross-check. These lists
     previously diverged: this parser matched a bare "rest", so
     "no rest days" was read as a sleep goal. */
  const primaryMetric = metricEvidence(text);
  if (!primaryMetric) riskFlags.push("untrackable_outcome");

  return {
    primaryMetric,
    direction: has("less", "earlier", "reduce", "lose") ? "decrease" : has("consistent", "regular", "habit", "daily") ? "consistency" : "increase",
    social: has("team", "friends", "colleagues", "together", "group", "squad", "office"),
    requestedIntensity: riskFlags.includes("overexertion_language")
      ? "aggressive"
      : has("gentle", "easy", "slow", "beginner")
        ? "gentle"
        : "moderate",
    timeframeDays: /\bmonth\b/.test(t) ? 30 : /\bweek\b/.test(t) ? 7 : null,
    riskFlags,
    problematicPhrase: null,
  };
}

/* ── Reshape notices ──────────────────────────────────────────────
   Written to be honest and specific rather than a generic safety
   banner. The user asked for something; they are told plainly what
   we changed and why, and what we built instead. We never silently
   swap the goal. */

/* Read by someone who just had their goal changed on them. Short
   sentences, everyday words, and the reason first — a person who
   doesn't understand why you overrode them will assume you didn't
   listen. No "bounded", no "baseline", no "metric". */
const RESHAPE_COPY: Record<RiskFlag, (phrase: string | null) => string> = {
  rapid_weight_loss: () =>
    "Losing weight that fast isn't safe to aim for, and weight isn't a fair thing to score you on anyway — it moves for reasons that have nothing to do with effort. So we've built this around the activity underneath it, which is the part you control.",
  calorie_restriction: () =>
    "We don't build challenges around eating less. This app is about moving and resting, never about cutting food — so we've built it around what you do instead.",
  overexertion_language: (p) =>
    `We've kept this moderate${p ? ` instead of matching "${p}"` : ""}. Challenges here only ask for a little more than you already do, and always leave rest days. That's what makes them finishable.`,
  untrackable_outcome: () =>
    "A phone can't measure what you asked for, so we've picked the closest thing it can.",
  medical_territory: () =>
    "You mentioned something medical, so we've made this a gentle one. It isn't medical advice — check with a doctor first if anything is unresolved.",
};

const RISK_PRIORITY: RiskFlag[] = [
  "calorie_restriction",
  "rapid_weight_loss",
  "medical_territory",
  "overexertion_language",
  "untrackable_outcome",
];

function buildReshapeNotice(intent: ParsedIntent): string | null {
  const flags = RISK_PRIORITY.filter((f) => intent.riskFlags.includes(f));
  if (flags.length === 0) return null;
  // Lead with the most serious, then append the intensity note if
  // it isn't already the headline.
  const parts = flags
    .slice(0, 2)
    .map((f) => RESHAPE_COPY[f](intent.problematicPhrase));
  return parts.join(" ");
}

/* ── Mapping ──────────────────────────────────────────────────── */

function chooseMetric(intent: ParsedIntent): MetricId | null {
  if (intent.primaryMetric) return intent.primaryMetric;

  /* No metric was extracted, but several goals still have an honest
     behavioural proxy. Refusing these would be both unhelpful and,
     in the medical case, actively worse for the user: someone
     returning from injury who gets turned away simply trains
     unguided. We would rather hand them the gentlest thing we build.

     - weight/diet goals   → the behaviour underneath the outcome
     - medical mentions    → a deliberately easy activity challenge,
                             with the medical notice attached */
  const proxyWorthy: RiskFlag[] = [
    "rapid_weight_loss",
    "calorie_restriction",
    "medical_territory",
    "overexertion_language",
  ];
  if (intent.riskFlags.some((f) => proxyWorthy.includes(f))) {
    return "active_minutes";
  }

  // Genuinely non-physical goals (a feeling, a mood) have no proxy.
  return null;
}

function chooseMechanic(intent: ParsedIntent, metric: MetricId): MechanicId {
  if (intent.social) return "team_total";
  if (metric === "sleep_hours") return "n_of_m";
  if (intent.direction === "consistency") return "n_of_m";
  if (intent.direction === "increase") return "progression";
  return "n_of_m";
}

function chooseDifficulty(intent: ParsedIntent): Difficulty {
  // "Aggressive" is treated as a signal about motivation, not as an
  // instruction about load. Anyone asking for hardcore gets moderate.
  if (intent.riskFlags.length > 0) return "easy";
  switch (intent.requestedIntensity) {
    case "gentle":
      return "easy";
    case "aggressive":
      return "moderate";
    default:
      return "moderate";
  }
}

export function buildFromIntent(
  intent: ParsedIntent,
  ctx: ChallengeContext,
  constraints: ConstraintFlag[] = [],
): AuthoringOutcome {
  const metric = chooseMetric(intent);

  if (!metric) {
    return {
      kind: "refused",
      reason:
        "This one isn't something a phone or fitness tracker can measure, so we can't turn it into a challenge that tracks itself.",
      suggestion:
        "Try something tied to a behaviour — sleeping earlier, moving more during the day, or logging workouts through the week.",
    };
  }

  let mechanic = chooseMechanic(intent, metric);
  const difficulty = chooseDifficulty(intent);

  // Respect declared health constraints over the chosen mechanic.
  const blocked = constraints.flatMap(
    (f) =>
      ({
        injury_recovering: ["progression", "head_to_head"],
        pregnant_postpartum: ["progression", "head_to_head", "streak"],
        cardiac_or_bp: ["progression", "head_to_head"],
      })[f] ?? [],
  );
  if (blocked.includes(mechanic)) mechanic = "n_of_m";

  const def = MECHANIC_BY_ID[mechanic];
  if (!def.validMetrics.includes(metric)) mechanic = "n_of_m";

  const chosen = MECHANIC_BY_ID[mechanic];
  const requested = intent.timeframeDays ?? 14;
  const durationDays = Math.min(
    Math.max(requested, chosen.minDuration),
    chosen.maxDuration,
  );

  const target = computeTarget(metric, difficulty, constraints);
  const completionRule = buildCompletionRule(
    chosen,
    durationDays,
    metric,
    difficulty,
  );

  const skeleton: Skeleton = {
    mechanic,
    metric,
    durationDays,
    target,
    completionRule,
    difficulty,
    contextKey: ctx.contextKey,
    archetypeKey: archetypeKey(mechanic, metric, difficulty),
    weekSeed: 0,
    origin: "user_authored",
  };

  /* Same gate as the generated slate. A user-authored challenge gets
     no special dispensation — if it cannot pass, it is refused. */
  const check = validate(skeleton, constraints);
  if (!check.ok) {
    return {
      kind: "refused",
      reason: `We couldn't build a safe version of that: ${check.violations[0]}.`,
      suggestion: "Try a gentler timeframe, or a goal focused on consistency.",
    };
  }

  return {
    kind: "built",
    skeleton,
    reshapeNotice: buildReshapeNotice(intent),
  };
}
