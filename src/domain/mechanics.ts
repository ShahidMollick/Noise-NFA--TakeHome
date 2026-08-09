import type { CalendarEvent, ChallengeContext } from "./context";
import type { Difficulty, MechanicId, MetricId } from "./types";

/* ════════════════════════════════════════════════════════════════
   MECHANIC LIBRARY

   Each mechanic declares its own preconditions. Selection is then a
   filter over these declarations plus a weighted sample — not a
   judgment call made at runtime.

   Provenance is recorded per mechanic because the brief invites us
   to steal from mechanics that demonstrably work, and an operator
   reviewing the slate should be able to see the lineage.
   ════════════════════════════════════════════════════════════════ */

export type Mechanic = {
  id: MechanicId;
  label: string;
  /** Which public product this is borrowed from, and why it works. */
  provenance: string;
  /** "Good if …" — who this suits, on the card, in the second person.
   *
   *  Four cards can share a purpose and still be worth choosing
   *  between, but only if the difference is stated. This is that
   *  statement, and it is a lookup rather than a generated line for
   *  the same reason the target is: the mechanic is already decided
   *  deterministically, so its description has nothing to infer.
   *
   *  A PREFERENCE, never a medical state. "You want to build up
   *  gradually" is safe to advertise; "you're recovering from a knee
   *  injury" is a clinical claim, and a card that recruits on one is
   *  the failure the safety gate exists to prevent. Declared
   *  constraints REMOVE mechanics (see CONSTRAINT_CAPS) — they must
   *  never sell one. */
  fitLine: string;
  validMetrics: MetricId[];
  needsOutdoor: boolean;
  minDuration: number;
  maxDuration: number;
  /** Social mechanics need a group to be meaningful. */
  minParticipants: number;
  /** Only surfaced when the calendar supplies the trigger. */
  requiresCalendarEvent?: CalendarEvent[];
  completionKind:
    | "n_of_m_days"
    | "cumulative_total"
    | "team_pooled"
    | "longest_streak";
  /** Rest days built into the rule rather than bolted on. */
  restDaysAllowed: (durationDays: number) => number;
};

export const MECHANICS: Mechanic[] = [
  {
    id: "streak",
    label: "Streak",
    provenance:
      "Duolingo — an unbroken daily chain is the strongest habit-forming mechanic in consumer software. The rest-day freeze is what stops one missed day from ending the relationship.",
    fitLine: "not breaking a chain is what keeps you honest",
    // Deliberately excludes workouts_logged: a streak demands
    // consecutive days, and consecutive training days leave no
    // recovery. Sleep and active minutes are safe to chain daily.
    validMetrics: ["active_minutes", "sleep_hours"],
    needsOutdoor: false,
    minDuration: 5,
    maxDuration: 21,
    minParticipants: 1,
    completionKind: "longest_streak",
    // One freeze per week. Both a retention feature and a safety one.
    restDaysAllowed: (d) => Math.max(1, Math.floor(d / 7)),
  },
  {
    id: "accumulation",
    label: "Accumulation",
    provenance:
      "Strava monthly distance challenges — a single pooled total the user chips away at, forgiving of any individual bad day.",
    fitLine: "your week is unpredictable and you'd rather chip away at it",
    validMetrics: ["steps", "active_minutes", "workouts_logged"],
    needsOutdoor: false,
    minDuration: 7,
    maxDuration: 30,
    minParticipants: 1,
    completionKind: "cumulative_total",
    restDaysAllowed: (d) => Math.floor(d / 4),
  },
  {
    id: "n_of_m",
    label: "Consistency",
    provenance:
      "The most inclusive mechanic available: hit the target on N of M days. Survives illness, travel and a bad week, which matters for a mass-market audience.",
    fitLine: "you want room to miss days without losing it",
    validMetrics: [
      "steps",
      "active_minutes",
      "workouts_logged",
      "sleep_hours",
    ],
    needsOutdoor: false,
    minDuration: 7,
    maxDuration: 21,
    minParticipants: 1,
    completionKind: "n_of_m_days",
    restDaysAllowed: (d) => Math.ceil(d * 0.3),
  },
  {
    id: "progression",
    label: "Progression",
    provenance:
      "Couch-to-5K style laddering — the target climbs by a bounded increment each week rather than sitting flat at a maximum.",
    fitLine: "you want to build up gradually rather than start hard",
    validMetrics: ["steps", "active_minutes"],
    needsOutdoor: false,
    minDuration: 10,
    maxDuration: 28,
    minParticipants: 1,
    completionKind: "n_of_m_days",
    restDaysAllowed: (d) => Math.max(2, Math.floor(d / 5)),
  },
  {
    id: "team_total",
    label: "Team total",
    provenance:
      "Strava clubs — a pooled goal means an individual's weak day is absorbed by the group. Strong for the after-work colleague use case, and it lowers the personal stakes of falling behind.",
    fitLine: "you'd rather not be doing this alone",
    validMetrics: ["steps", "active_minutes"],
    needsOutdoor: false,
    minDuration: 5,
    maxDuration: 14,
    minParticipants: 3,
    completionKind: "team_pooled",
    restDaysAllowed: (d) => Math.floor(d / 3),
  },
  {
    id: "head_to_head",
    label: "Head to head",
    provenance:
      "Apple Fitness competitions — 1:1 scoring on percentage of personal goal, so a beginner can beat a marathoner. Competing on relative effort rather than absolute output is what makes it inclusive.",
    fitLine: "a bit of competition actually helps you",
    validMetrics: ["active_minutes", "steps"],
    needsOutdoor: false,
    minDuration: 7,
    maxDuration: 7,
    minParticipants: 2,
    completionKind: "n_of_m_days",
    restDaysAllowed: (d) => Math.floor(d / 7),
  },
  {
    id: "comeback_reset",
    label: "Comeback",
    provenance:
      "WHOOP's post-strain recovery framing — a deliberately gentle re-entry after a break or an indulgent period. Entry difficulty is capped at easy by design.",
    /* "A break" — a holiday, a festival, a lazy month. NOT an injury.
       Injury is a declared constraint that removes mechanics and caps
       targets; it is never something a card offers to help with. */
    fitLine: "you're easing back in after a break",
    validMetrics: ["active_minutes", "sleep_hours", "steps"],
    needsOutdoor: false,
    minDuration: 5,
    maxDuration: 14,
    minParticipants: 1,
    requiresCalendarEvent: ["post_diwali", "new_year_reset"],
    completionKind: "n_of_m_days",
    restDaysAllowed: (d) => Math.ceil(d * 0.4),
  },
];

export const MECHANIC_BY_ID: Record<MechanicId, Mechanic> = Object.fromEntries(
  MECHANICS.map((m) => [m.id, m]),
) as Record<MechanicId, Mechanic>;

/* ────────────────────────────────────────────────────────────────
   THE FILTER — this is the entire "reasoning" step at runtime.
   Pure predicate evaluation over declared preconditions.
   ──────────────────────────────────────────────────────────────── */

export type EligibilityResult = {
  eligible: Mechanic[];
  /** Why each rejected mechanic was dropped — surfaced on the ops
   *  screen so slate composition is auditable, never a black box. */
  rejected: { id: MechanicId; reason: string }[];
};

export function eligibleMechanics(
  ctx: ChallengeContext,
  opts: { retiredArchetypes?: Set<string> } = {},
): EligibilityResult {
  const eligible: Mechanic[] = [];
  const rejected: { id: MechanicId; reason: string }[] = [];

  for (const m of MECHANICS) {
    if (m.needsOutdoor && !ctx.outdoorViable) {
      rejected.push({
        id: m.id,
        reason: `needs outdoor conditions — ${ctx.outdoorBlockedReason}`,
      });
      continue;
    }
    if (
      m.requiresCalendarEvent &&
      !m.requiresCalendarEvent.includes(ctx.calendarEvent)
    ) {
      rejected.push({
        id: m.id,
        reason: `needs a calendar trigger (${m.requiresCalendarEvent.join(" or ")}), current: ${ctx.calendarEvent}`,
      });
      continue;
    }
    eligible.push(m);
  }

  return { eligible, rejected };
}

/** Which metrics are sensible in this context, independent of
 *  mechanic. Air-quality months push work indoors, which makes
 *  step-count targets a poor fit. */
export function contextMetricPenalty(
  ctx: ChallengeContext,
  metric: MetricId,
): number {
  if (!ctx.outdoorViable && metric === "steps") return 0.5;
  if (ctx.morningsBlocked && metric === "sleep_hours") return 1.3;
  if (ctx.calendarEvent === "exam_season" && metric === "sleep_hours")
    return 1.6;
  if (ctx.calendarEvent === "post_diwali" && metric === "active_minutes")
    return 1.4;

  /* The brief's "Bengaluru · office crowd · weekday · 6pm energy" seed,
     expressed as arithmetic rather than as a name.

     A desk worker's step count is mostly decided by their commute
     before the day starts, so "20% more steps" cashes out as a long
     evening walk — the one thing an audience with a single free hour
     is least able to give. Twenty minutes of something is exactly what
     that hour holds. So the evening audience gets pushed off steps and
     onto active minutes, which is a real change in what the slate
     OFFERS rather than a change in what it is called. */
  if (ctx.eveningWindow && metric === "steps") return 0.6;
  if (ctx.eveningWindow && metric === "active_minutes") return 1.5;

  return 1;
}

/* ════════════════════════════════════════════════════════════════
   WHY THE METRIC PENALTY IS NO LONGER ENOUGH ON ITS OWN

   Four metrics are actually generatable (streak_days has no mechanic
   that accepts it), the slate holds four, and purpose diversity is now
   a hard rule. So every slate contains every metric exactly once, and
   contextMetricPenalty — which decides WHICH metrics get picked — has
   nothing left to decide.

   That was an unintended consequence of making diversity hard: the
   localisation still ran, still computed sensible numbers, and could
   no longer change anything a reader would see. Measured over 20
   weeks, the Mumbai-monsoon metric mix was identical to a clear week.

   The fix is that context stops choosing WHETHER a metric appears and
   starts choosing HOW HARD it is. That is the better product answer
   anyway: monsoon should not delete walking from the app, it should
   make this week's walking challenge a shorter, gentler one.
   ════════════════════════════════════════════════════════════════ */

/** Tilt toward easy where the context is working against a metric, and
 *  allow more where it is working for it. Bounded and symmetric —
 *  this shapes the ask, it never overrides a safety cap, which lives
 *  in policy.ts and is applied after this. */
export function contextDifficultyTilt(
  ctx: ChallengeContext,
  metric: MetricId,
  difficulty: Difficulty,
): number {
  const penalty = contextMetricPenalty(ctx, metric);
  if (penalty > 1.05) {
    // The context favours this metric — a real ask is reasonable.
    return difficulty === "easy" ? 0.7 : 1.3;
  }
  if (penalty < 0.95) {
    // The context is against it — keep it on the slate, keep it light.
    return difficulty === "easy" ? 1.8 : difficulty === "moderate" ? 1 : 0.4;
  }
  return 1;
}

/** Mechanic-level context bias. Kept separate from the metric penalty
 *  because they answer different questions — one is "can this audience
 *  produce this signal?", the other is "will this shape of ask suit
 *  them?". */
export function contextMechanicBoost(
  ctx: ChallengeContext,
  mechanic: MechanicId,
): number {
  /* After-work movement is a social occasion for the office crowd —
     it is literally the brief's own build-your-own example ("move more
     with my team after work"), so the slate should be able to offer it
     without being asked. */
  if (ctx.eveningWindow && mechanic === "team_total") return 1.4;

  /* An evening is a narrow, repeatable slot, which is what a chain
     wants. It is a poor fit for accumulation, whose whole appeal is
     chipping away whenever the day allows. */
  if (ctx.eveningWindow && mechanic === "streak") return 1.2;
  if (ctx.eveningWindow && mechanic === "accumulation") return 0.8;

  return 1;
}
