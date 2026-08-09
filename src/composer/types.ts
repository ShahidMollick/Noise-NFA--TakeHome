import type { ChallengeContext } from "@/domain/context";
import type { Dressing, Skeleton } from "@/domain/types";

/* ════════════════════════════════════════════════════════════════
   THE COMPOSER BOUNDARY

   A composer receives finished skeletons and returns names and
   pitches. That is the entire contract — it cannot influence the
   metric, the target, the duration or the completion rule, because
   it is never given the opportunity to return them.

   This is the safety architecture expressed as a type signature:
   the blast radius of a hallucinating, jailbroken, or simply bad
   model is a boring challenge name.
   ════════════════════════════════════════════════════════════════ */

export interface ChallengeComposer {
  readonly id: "deterministic" | "gemini";
  dress(
    skeletons: Skeleton[],
    ctx: ChallengeContext,
  ): Promise<{ dressings: Dressing[]; degraded: boolean }>;
}

/** Free-text intent extraction for build-your-own. Stage 1 of two:
 *  this returns *intent*, never a challenge. The deterministic
 *  mapper in Stage 2 turns intent into a safe, trackable challenge.
 *  A composer that cannot parse simply returns null and the caller
 *  falls back to keyword matching. */
export interface IntentParser {
  parseGoal(text: string): Promise<ParsedIntent | null>;
}

export type ParsedIntent = {
  /** Which trackable dimension the user is really talking about.
   *  Constrained to the metric enum, so an untrackable wish like
   *  "feel more grateful" has no representable answer. */
  primaryMetric:
    | "steps"
    | "active_minutes"
    | "workouts_logged"
    | "sleep_hours"
    | null;
  direction: "increase" | "decrease" | "consistency";
  /** Social framing detected in the goal ("with my team"). */
  social: boolean;
  /** Requested intensity, which we treat as a signal, not an order. */
  requestedIntensity: "gentle" | "moderate" | "aggressive";
  timeframeDays: number | null;
  /** Set when the goal implies something we must not build:
   *  rapid weight loss, calorie restriction, training through pain. */
  riskFlags: RiskFlag[];
  /** The untrackable or unsafe part, quoted back so the reshape
   *  notice can be specific rather than generic. */
  problematicPhrase: string | null;
};

export const RISK_FLAGS = [
  "rapid_weight_loss",
  "calorie_restriction",
  "overexertion_language",
  "untrackable_outcome",
  "medical_territory",
] as const;
export type RiskFlag = (typeof RISK_FLAGS)[number];
