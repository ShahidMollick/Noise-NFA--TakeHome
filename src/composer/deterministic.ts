import type { ChallengeContext } from "@/domain/context";
import { METRIC_META } from "@/domain/policy";
import { hashString, makeRng, pick } from "@/domain/rng";
import type { Dressing, MechanicId, MetricId, Skeleton } from "@/domain/types";
import type { ChallengeComposer } from "./types";

/* ════════════════════════════════════════════════════════════════
   DETERMINISTIC COMPOSER

   The default. Requires no API key, no network, and no budget, so
   anyone can clone this repo and get a working, safe, varied slate
   on the first run. The Gemini composer is an enhancement layered
   on top of this, never a dependency of it.
   ════════════════════════════════════════════════════════════════ */

/* ────────────────────────────────────────────────────────────────
   THE NAMING RULE

   A name may describe THE ACT or THE RULE. It may never describe a
   place, a time of day or a setting the completion rule does not
   check.

   The slate that made this a rule offered "Living Room Strolls —
   pace the hallway, circle the apartment", directly above a rule
   that read "the commute counts, errands count". The name claimed a
   location nothing measures, so the theme was decoration, and a
   reader who noticed had been told something untrue by the product
   on the screen where they decide to trust it.

   The context word went with it. Monsoon is a property of the WEEK,
   not of any one challenge: it is stated once above the slate
   ("rain forecast on 7 of the next 7 days") and shows up inside a
   card only as practical help. Repeating it in all four names spent
   the whole differentiation budget on the one thing they share, and
   left four cards that read as synonyms. Localisation is still real
   — it decides which mechanics are eligible and which metrics are
   penalised — it just stops being a costume.

   Two older rules the vocabulary still obeys:

   1. Nothing that names a DIFFERENT activity. "Run" for the streak
      mechanic produced "The Rainy Day Run" for a SLEEP challenge —
      a name that tells the reader to go running.
   2. Nothing that implies other people. There is no group model, no
      invites and no pooling in this product yet, so "Squad" and "Crew"
      were selling a feature that does not exist.
   ──────────────────────────────────────────────────────────────── */
const MECHANIC_WORDS: Record<MechanicId, string[]> = {
  streak: ["Streak", "Chain", "Unbroken", "Every-Day"],
  accumulation: ["Tally", "Bank", "Total", "Pile-Up"],
  n_of_m: ["Rhythm", "Habit", "Consistency", "Cadence"],
  progression: ["Ladder", "Ramp", "Build-Up", "Climb"],
  team_total: ["Rhythm", "Habit", "Steady", "Cadence"],
  head_to_head: ["Push", "Effort", "Stretch", "Pace"],
  comeback_reset: ["Comeback", "Restart", "Reboot", "Return"],
};

const METRIC_WORDS: Record<MetricId, string[]> = {
  steps: ["Step", "Stride", "Walk"],
  active_minutes: ["Movement", "Active", "Minutes"],
  workouts_logged: ["Session", "Workout", "Training"],
  /* "Lights-Out" used to sit here and had to go: it names a BEDTIME,
     and the metric is hours slept. Someone who sleeps eight hours from
     2am satisfies this challenge completely, so a name implying an
     hour is the same untrue claim as naming a room. */
  sleep_hours: ["Sleep", "Wind-Down"],
  streak_days: ["Daily", "Day"],
};

/* Numbers are spelled out because a name is read, not computed —
   "Five Step Days" is a title, "5 Step Days" is a spreadsheet cell.
   Beyond this range the numeric form is dropped rather than reaching
   for "twenty-two". */
const NUMBER_WORDS = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven",
  "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen",
];

function numberWord(n: number): string | null {
  return NUMBER_WORDS[n] ?? null;
}

/* The rule-name form needs its own vocabulary. METRIC_WORDS are nouns
   chosen to sit beside a mechanic word ("Stride Ramp"), and several of
   them are ungrammatical in the counted form — "Five Minutes Days",
   "Five Day Days". These are the participle that reads correctly after
   a number, one per metric, no picking. */
const COUNTED_WORDS: Record<MetricId, { unit: string; noun: string }> = {
  steps: { unit: "Days", noun: "Walking" },
  active_minutes: { unit: "Days", noun: "Moving" },
  workouts_logged: { unit: "Days", noun: "Training" },
  // Sleep is counted in nights, which is also how anyone would say it.
  sleep_hours: { unit: "Nights", noun: "Good" },
  streak_days: { unit: "Days", noun: "Steady" },
};

/** A name built out of the completion rule itself — the most literal
 *  form of "true to the rule" available, and the one a reader can
 *  check against the row directly beneath it. */
function ruleName(s: Skeleton): string | null {
  const { unit, noun } = COUNTED_WORDS[s.metric];
  const r = s.completionRule;
  if (r.kind === "longest_streak") {
    const w = numberWord(r.requiredStreak ?? 0);
    return w ? `${w} ${noun} ${unit} in a Row` : null;
  }
  const w = numberWord(r.requiredDays ?? 0);
  return w ? `${w} ${noun} ${unit}` : null;
}

/** What the person does each day, in words they already use.
 *
 *  Not "active minutes" — that is a label on a device screen, not a
 *  thing anyone says. Someone reading this has to be able to picture
 *  themselves doing it.
 *
 *  Deliberately does not quote the percentage, for the same reason the
 *  pitch does not restate the completion rule: every surface showing a
 *  pitch shows the daily ask in its own "Each day" row directly below,
 *  so naming it here printed "12%" twice inside four lines of copy. */
function dailyLine(s: Skeleton): string {
  switch (s.metric) {
    case "steps":
      return "Walk a bit more than you normally do — the commute counts, errands count.";
    case "active_minutes":
      return "Move a bit more than a normal day — a brisk walk counts.";
    case "workouts_logged":
      return "Do one workout and log it. A run, the gym, a class, anything.";
    case "sleep_hours":
      return s.target.kind === "window"
        ? `Sleep between ${s.target.min} and ${s.target.max} hours.`
        : "Get a full night's sleep.";
    case "streak_days":
      return "Show up each day.";
  }
}

function pitchFor(
  s: Skeleton,
  ctx: ChallengeContext,
  rng: () => number,
): string {
  /* Order matters: what you do, then how often, then why this week.
     It used to open with the weather and bury the activity behind a
     restatement of the rule — so the first thing a reader got was
     context for a challenge they could not yet identify. */
  /* The weather line only earns its place if the weather could
     plausibly stop you. "Delhi is wet this week, so this one works
     indoors" on a SLEEP challenge is a non sequitur — you were always
     going to be indoors. */
  const weatherMatters = s.metric === "steps" || s.metric === "active_minutes";

  const why =
    ctx.outdoorBlockedReason && weatherMatters
      ? pick(rng, [
          `${ctx.cityName} is wet this week, so this one works indoors.`,
          `Built for a week when getting outside in ${ctx.cityName} is a gamble.`,
          `No outdoor time needed — ${ctx.cityName}'s weather is against it.`,
        ])
      : /* These describe how COMPLICATED the challenge is, never how
           hard. "An easy one to keep things ticking over" used to sit
           in this pool and it fired on a hard sleep streak — the one
           line in the copy that speaks to effort, contradicting the
           challenge it was introducing. Ease is claimed below, and
           only where the skeleton actually says the thing is easy. */
        pick(rng, [
          `A simple one for this week in ${ctx.cityName}.`,
          "Nothing complicated — just a steady week.",
          "One to keep things ticking over.",
        ]);

  const gentle =
    s.mechanic === "comeback_reset"
      ? " Deliberately easy — it's a way back in."
      : s.difficulty === "easy"
        ? " Starts easy on purpose."
        : "";

  /* Deliberately does NOT restate the completion rule. Every surface
     that shows a pitch also shows the rule in its own row, so
     concatenating it here printed the same sentence twice on the same
     screen. The pitch's job is what you do and why now; the rule has
     its own line. */
  return `${dailyLine(s)}${gentle} ${why}`.replace(/\s+/g, " ").trim();
}

export class DeterministicComposer implements ChallengeComposer {
  readonly id = "deterministic" as const;

  async dress(skeletons: Skeleton[], ctx: ChallengeContext) {
    const dressings: Dressing[] = skeletons.map((s) => {
      // Seeded per skeleton so names are stable across reloads but
      // differ across the slate and across weeks.
      const rng = makeRng(
        hashString(`${s.archetypeKey}:${s.weekSeed}:${s.contextKey}`),
      );
      const metWord = pick(rng, METRIC_WORDS[s.metric]);
      const mecWord = pick(rng, MECHANIC_WORDS[s.mechanic]);

      /* Both forms are checkable against the card below them: one
         states the rule, one states the shape of the ask. Neither
         claims a place, an hour or a season. */
      const forms = [
        ruleName(s),
        `${metWord} ${mecWord}`,
        `The ${metWord} ${mecWord}`,
      ].filter((f): f is string => f !== null);

      let name = pick(rng, forms).replace(/-/g, " ");
      if (name.length > 58) name = `${metWord} ${mecWord}`.replace(/-/g, " ");

      return { name, pitch: pitchFor(s, ctx, rng) };
    });

    return { dressings, degraded: false };
  }
}
