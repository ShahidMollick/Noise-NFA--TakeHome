import { z } from "zod";

/* ────────────────────────────────────────────────────────────────
   THE TRACKABILITY GATE
   This enum is the gate. A metric that is not in this list cannot
   be expressed in the type system, so no challenge — generated,
   user-authored, or LLM-hallucinated — can reference it.
   Every entry maps to something a phone or any fitness tracker
   emits without special hardware.
   ──────────────────────────────────────────────────────────────── */
export const METRICS = [
  "steps",
  "active_minutes",
  "workouts_logged",
  "sleep_hours",
  "streak_days",
] as const;
export const MetricId = z.enum(METRICS);
export type MetricId = z.infer<typeof MetricId>;

/* Mechanic archetypes, borrowed from products that demonstrably work.
   See mechanics.ts for the preconditions attached to each. */
export const MECHANIC_IDS = [
  "streak", // Duolingo: unbroken daily chain, with a rest-day freeze
  "accumulation", // Strava: pile up a total over the window
  "n_of_m", // forgiving consistency: 4 of 7 days
  "progression", // bounded ramp: each week a little more
  "team_total", // Strava clubs: pooled goal, hides individual weakness
  "head_to_head", // Apple Fitness: 1:1 competition on relative effort
  "comeback_reset", // WHOOP: post-indulgence re-entry, deliberately gentle
] as const;
export const MechanicId = z.enum(MECHANIC_IDS);
export type MechanicId = z.infer<typeof MechanicId>;

export const Difficulty = z.enum(["easy", "moderate", "hard"]);
export type Difficulty = z.infer<typeof Difficulty>;

/* ────────────────────────────────────────────────────────────────
   SELF-REPORTED ACTIVITY LEVEL

   Declared at onboarding in one question, three options. It exists to
   answer the question a card could not previously answer: HOW MUCH?

   A relative target has no number until the challenge has measured
   the participant, which took three days — so the first thing a new
   user met was the mechanism rather than a figure, and the join
   decision ("can I do this?") was unanswerable at the moment it had
   to be made. A declared level gives every card a real number
   immediately and gives day one a goal instead of a notice.

   It is a STARTING GUESS, never the final word. The measured
   baseline still runs and still overrides this the moment it exists
   — see observedBaseline in progress.ts. Nothing about the safety
   ceiling changes: a declared level feeds the same bounded ramp as a
   measured one, so the worst a wrong answer can do is set a target
   up to 20% above a normal day for somebody slightly fitter or less
   fit than they said.

   No conflict with the no-user-data rule: this is three taps the
   person chooses to give, in the app, which is what every tracker
   asks on day one. */
export const ACTIVITY_LEVELS = ["low", "moderate", "high"] as const;
export const ActivityLevel = z.enum(ACTIVITY_LEVELS);
export type ActivityLevel = z.infer<typeof ActivityLevel>;

/* Health constraints declared at onboarding. These cap targets
   regardless of what the generator, the user, or the LLM asks for. */
export const CONSTRAINT_FLAGS = [
  "injury_recovering",
  "pregnant_postpartum",
  "cardiac_or_bp",
] as const;
export const ConstraintFlag = z.enum(CONSTRAINT_FLAGS);
export type ConstraintFlag = z.infer<typeof ConstraintFlag>;

/* ────────────────────────────────────────────────────────────────
   TARGET SPEC

   `relative_to_baseline` is the default and the reason safety is
   structural rather than hoped for: nobody is ever asked to exceed
   a bounded increment over what they already do. It also solves
   cold start — the challenge measures its own baseline.

   `window` exists only for metrics with a real clinical range
   (sleep). `absolute` is a deliberate escape hatch for count-style
   metrics (workouts logged) where a baseline delta is meaningless.
   ──────────────────────────────────────────────────────────────── */
export const TargetSpec = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("relative_to_baseline"),
    deltaPct: z.number().min(0).max(0.2), // hard ceiling; see policy.ts
    floor: z.number().positive(), // never ask below this
    ceiling: z.number().positive(), // never ask above this
    baselineDays: z.number().int().min(1).max(7).default(3),
  }),
  z.object({
    kind: z.literal("absolute"),
    value: z.number().positive(),
  }),
  z.object({
    kind: z.literal("window"),
    min: z.number().positive(),
    max: z.number().positive(),
  }),
]);
export type TargetSpec = z.infer<typeof TargetSpec>;

/* Completion rules are forgiving by construction. `requiredDays`
   is always < durationDays for multi-day challenges: an all-or-
   nothing rule is rejected by the validator as non-inclusive. */
export const CompletionRule = z.object({
  kind: z.enum([
    "n_of_m_days",
    "cumulative_total",
    "team_pooled",
    "longest_streak",
  ]),
  requiredDays: z.number().int().positive().optional(),
  /** For longest_streak: consecutive qualifying days needed. */
  requiredStreak: z.number().int().positive().optional(),
  /** Streak freezes / rest days. For a streak mechanic this is the
   *  number of misses that do NOT break the chain — a retention
   *  feature and a safety valve at the same time. */
  restDaysAllowed: z.number().int().min(0).default(0),
  /** Progression mechanics step the target up each week by this
   *  fraction. Bounded by MAX_RAMP_PCT like every other increment —
   *  a ramp that compounds without a cap is the classic way a
   *  well-meaning challenge becomes an injury. */
  weeklyRampPct: z.number().min(0).max(0.1).optional(),
  humanReadable: z.string().min(1),
});
export type CompletionRule = z.infer<typeof CompletionRule>;

export const Challenge = z.object({
  id: z.string(),
  name: z.string().min(3).max(60),
  pitch: z.string().min(10).max(200),
  mechanic: MechanicId,
  metric: MetricId,
  durationDays: z.number().int().min(1).max(30),
  target: TargetSpec,
  completionRule: CompletionRule,
  difficulty: Difficulty,

  /* Provenance — lets the operator screen explain *why* a challenge
     exists, and lets the novelty check dedupe across weeks. */
  contextKey: z.string(), // e.g. "mumbai:july:monsoon"
  archetypeKey: z.string(), // mechanic × metric × difficulty band
  weekSeed: z.number().int(),
  origin: z.enum(["generated", "user_authored"]),
  composedBy: z.enum(["deterministic", "gemini"]),

  /* Set when a user-authored goal had to be reshaped. Surfaced to
     the user verbatim — we never silently swap what they asked for. */
  reshapeNotice: z.string().nullable().default(null),

  createdAt: z.string(),
});
export type Challenge = z.infer<typeof Challenge>;

/* The skeleton is everything decided before the LLM is involved.
   Note it carries no name and no pitch — those are the only two
   fields the model is trusted with. */
export type Skeleton = Omit<
  Challenge,
  "id" | "name" | "pitch" | "createdAt" | "composedBy" | "reshapeNotice"
>;

export type Dressing = { name: string; pitch: string };
