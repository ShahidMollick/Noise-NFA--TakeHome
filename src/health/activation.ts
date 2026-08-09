import { METRIC_META } from "@/domain/policy";
import type { MetricId } from "@/domain/types";
import { ACTIVATION_PCT_THRESHOLD } from "./framework";

/* ════════════════════════════════════════════════════════════════
   THE QUALIFYING FLOOR — why naive activation is worthless

   A phone logs steps whether or not you joined anything. Walking to
   the bus is ~800 steps. If a qualifying day were simply value > 0,
   every step challenge would report ~100% activation and the metric
   would measure nothing at all.

   Sleep is the cleanest case: a tracker records it automatically
   every single night. "Sleep data exists" is not a behaviour
   change. It has to mean the behaviour actually moved.

   So the floor is metric-specific and calibrated against passive
   accrual, not a single global threshold.
   ════════════════════════════════════════════════════════════════ */

export type QualifyingInput = {
  metric: MetricId;
  value: number;
  targetThatDay: number;
  /** The participant's own pre-join median for this metric. Only
   *  consulted for passive metrics. */
  ambientBaseline: number | null;
  /** Longest single bout, where the metric can be gamed by
   *  scattered accumulation. */
  longestBoutMinutes?: number;
};

/* ── THE FLOOR FOR A PASSIVE METRIC ──────────────────────────────

   A flat multiple of ambient cannot be the bar when the target is
   itself derived from ambient. A moderate step challenge asks for
   baseline +15%; a 1.3× ambient floor then sits at 113% OF THAT
   TARGET. So a participant who hit their goal exactly was scored as
   not having made a real attempt — activation, which is defined as a
   50% bar, was silently a 113% bar, and completion could barely be
   reached at all.

   The fix keeps both properties the floor was trying to hold at once:

     floor = ambient + threshold × (target − ambient)

   Half the DISTANCE the challenge is asking you to travel, rather than
   half the distance from zero. It is always above passive accrual (so
   walking to the bus never counts) and always below the target (so
   hitting your goal always does). Where the target sits at or below
   ambient — an absolute target, or the safe floor during calibration —
   there is no increment to halve, and the flat multiple is correct. */
function passiveFloor(
  reference: number,
  targetThatDay: number,
  meta: { ambientFactor: number },
): number {
  return targetThatDay > reference
    ? reference + ACTIVATION_PCT_THRESHOLD * (targetThatDay - reference)
    : reference * meta.ambientFactor;
}

export function isQualifying(input: QualifyingInput): boolean {
  const { metric, value, targetThatDay, ambientBaseline } = input;
  const meta = METRIC_META[metric];

  if (metric === "sleep_hours") {
    // Must land INSIDE the healthy window. More is not better, and
    // simply having data is not participation.
    return value >= 7 && value <= meta.safeCeiling;
  }

  if (metric === "workouts_logged") {
    // Explicit user action; no ambient noise to clear.
    return value >= 1;
  }

  const hitsTarget = targetThatDay > 0 && value / targetThatDay >= ACTIVATION_PCT_THRESHOLD;
  if (!hitsTarget) return false;

  if (meta.passive) {
    /* Fall back to a population prior rather than skipping the check.
       The participant's own median is unknown for exactly the first
       few days — which is exactly the window activation is measured
       in — so "no baseline yet" must not mean "no floor". Skipping it
       made every step challenge report ~100% activation: the failure
       this whole floor exists to prevent. */
    const reference =
      ambientBaseline && ambientBaseline > 0
        ? ambientBaseline
        : (meta.populationAmbient ?? 0);

    if (reference > 0 && value < passiveFloor(reference, targetThatDay, meta))
      return false;
  }

  if (meta.minBoutMinutes && input.longestBoutMinutes !== undefined) {
    if (input.longestBoutMinutes < meta.minBoutMinutes) return false;
  }

  return true;
}

/** The numeric bar a day has to clear, as one number.
 *
 *  Exported so the participant's screen can quote the SAME figure the
 *  scoring uses. Re-deriving "about half the target" in the UI is how
 *  an app ends up telling someone 3,360 steps will do while the engine
 *  silently wants 6,160. */
export function qualifyingThreshold(
  metric: MetricId,
  targetThatDay: number,
  ambientBaseline: number | null,
): number {
  const meta = METRIC_META[metric];
  if (metric === "sleep_hours") return 7;
  if (metric === "workouts_logged") return 1;

  const byTarget = targetThatDay * ACTIVATION_PCT_THRESHOLD;
  if (!meta.passive) return byTarget;

  const reference =
    ambientBaseline && ambientBaseline > 0
      ? ambientBaseline
      : (meta.populationAmbient ?? 0);
  if (reference <= 0) return byTarget;

  return Math.max(byTarget, passiveFloor(reference, targetThatDay, meta));
}

/** Human-readable explanation of the floor, for the operator screen.
 *  An operator asking "why is activation only 31%?" should be able
 *  to see exactly what bar participants had to clear. */
export function describeQualifyingFloor(metric: MetricId): string {
  const meta = METRIC_META[metric];
  switch (metric) {
    case "sleep_hours":
      return "a night inside the 7–9h window (sleep is logged automatically, so merely having data doesn't count)";
    case "workouts_logged":
      return "at least one logged workout";
    case "steps":
      return `at least ${Math.round(ACTIVATION_PCT_THRESHOLD * 100)}% of the way from their own ambient step median to the target — phones count steps passively, so the bar is measured from a normal day, not from zero. Before that median is known, a prior of ${meta.populationAmbient?.toLocaleString()} stands in`;
    case "active_minutes":
      return `at least ${Math.round(ACTIVATION_PCT_THRESHOLD * 100)}% of the way from ambient to target, in a bout of at least ${meta.minBoutMinutes} minutes`;
    default:
      return `≥${Math.round(ACTIVATION_PCT_THRESHOLD * 100)}% of target`;
  }
}
