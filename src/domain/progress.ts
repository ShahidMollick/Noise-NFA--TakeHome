import { qualifyingThreshold } from "@/health/activation";
import { METRIC_META, targetForDay, type DailyTarget } from "./policy";
import type { Challenge, MetricId } from "./types";

/* ════════════════════════════════════════════════════════════════
   PARTICIPANT PROGRESS

   Everything the person who joined actually sees, derived from the
   append-only activity log and the challenge's own completion rule.
   Nothing here is stored: a progress view is a pure function of
   (challenge, join day, today, logged days), for the same reason the
   operator screen derives its funnel at read time — the definition
   of "done" is a product judgment that will change, and changing it
   should be a code edit rather than a data migration.

   This module is also the SINGLE SOURCE OF TRUTH for completion.
   The operator dashboard imports isComplete() from here rather than
   re-deriving it, so the number a participant sees on their own
   screen and the number that decides an archetype's fate can never
   drift apart.
   ════════════════════════════════════════════════════════════════ */

export type LoggedDay = {
  dayIndex: number;
  value: number;
  targetThatDay: number;
  pctOfTarget: number;
  isQualifying: boolean;
};

export type DayState =
  /** Cleared the qualifying floor. */
  | "hit"
  /** Logged something, but under the floor. */
  | "missed"
  /** A miss the mechanic's freeze absorbed without breaking the chain. */
  | "frozen"
  /** Past, nothing logged at all. */
  | "skipped"
  /** Today, not yet logged. */
  | "today"
  | "future";

export type DayCell = {
  dayIndex: number;
  state: DayState;
  /** Inside the baseline window — the challenge is still measuring,
   *  so the target shown was provisional and deliberately low. */
  isCalibration: boolean;
  value: number | null;
  target: number;
  pct: number | null;
};

export type Phase = "upcoming" | "calibrating" | "active" | "ended";

export type Progress = {
  phase: Phase;
  /** Today's index within the challenge. Negative before it opens,
   *  ≥ durationDays once it has ended. */
  dayIndex: number;
  daysElapsed: number;
  daysRemaining: number;

  /** The MEASURED baseline — the median of the calibration days, or
   *  null while that window is still open. Kept distinct from the
   *  declared one because the screen that says "your measured baseline
   *  came out at X" must not be able to quote a guess. */
  baseline: number | null;
  /** What the participant said about themselves at onboarding, worth a
   *  number for this metric. Used until the measured one exists. */
  declaredBaseline: number | null;
  /** Whichever of the two the targets on this screen were actually
   *  computed from. Measured wins the moment it exists. */
  effectiveBaseline: number | null;
  baselineDays: number;

  days: DayCell[];
  today: { target: DailyTarget; logged: LoggedDay | null } | null;

  qualifyingDays: number;
  requiredDays: number;
  restAllowance: number;
  restUsed: number;

  isStreakRule: boolean;
  currentStreak: number;
  longestStreak: number;

  complete: boolean;
  /** False once the rule is arithmetically out of reach. Used to soften
   *  the screen rather than to shame — see the note in the UI. */
  stillPossible: boolean;
};

/* ── Baseline ────────────────────────────────────────────────────
   The cold-start answer. A relative target needs to know what the
   participant already does, and asking them is worthless — people
   don't know their own step count. So the first `baselineDays` of the
   challenge measure it, running at the safe floor meanwhile.

   Median, not mean: one 20,000-step airport day would otherwise set a
   baseline nobody can live up to for the rest of the challenge. */
export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function baselineDaysFor(c: Pick<Challenge, "target">): number {
  return c.target.kind === "relative_to_baseline" ? c.target.baselineDays : 0;
}

/** The observed baseline, or null while still calibrating.
 *
 *  Deliberately NOT "wait until every calibration day is logged" — a
 *  participant who misses day 2 would then never leave calibration and
 *  would sit at the floor forever. Once the window has passed we use
 *  whatever was actually logged; if that is nothing at all, we stay at
 *  the floor, which is the safe end to fail toward. */
export function observedBaseline(
  c: Pick<Challenge, "target">,
  logs: LoggedDay[],
  dayIndex: number,
): number | null {
  const window = baselineDaysFor(c);
  if (window === 0) return null;
  if (dayIndex < window) return null;
  return median(
    logs.filter((l) => l.dayIndex < window).map((l) => l.value),
  );
}

/* ── Completion ──────────────────────────────────────────────────
   Read from the rule, never assumed. */

export function requiredDaysFor(c: Pick<Challenge, "completionRule" | "durationDays">): number {
  const r = c.completionRule;
  if (r.kind === "longest_streak") return r.requiredStreak ?? c.durationDays;
  return r.requiredDays ?? c.durationDays;
}

type StreakState = { current: number; longest: number; freezesUsed: number };

/** Streak with freezes, Duolingo-style: a freeze PRESERVES the chain
 *  without extending it. Extending it would let someone "earn" a
 *  streak on days they did nothing, which is exactly the hollow
 *  number the health framework refuses to optimise for. */
function runStreak(
  byDay: Map<number, LoggedDay>,
  throughDay: number,
  freezeAllowance: number,
): StreakState {
  let current = 0;
  let longest = 0;
  let freezesUsed = 0;

  for (let d = 0; d <= throughDay; d++) {
    const log = byDay.get(d);
    if (log?.isQualifying) {
      current++;
      longest = Math.max(longest, current);
    } else if (current > 0 && freezesUsed < freezeAllowance) {
      freezesUsed++;
    } else {
      current = 0;
    }
  }

  return { current, longest, freezesUsed };
}

export function isComplete(
  c: Pick<Challenge, "completionRule" | "durationDays">,
  logs: LoggedDay[],
): boolean {
  const required = requiredDaysFor(c);

  if (c.completionRule.kind === "longest_streak") {
    const byDay = new Map(logs.map((l) => [l.dayIndex, l]));
    const { longest } = runStreak(
      byDay,
      c.durationDays - 1,
      c.completionRule.restDaysAllowed,
    );
    return longest >= required;
  }

  return logs.filter((l) => l.isQualifying).length >= required;
}

/* ── The view ────────────────────────────────────────────────── */

export function buildProgress(input: {
  challenge: Challenge;
  startDay: number;
  joinedDay: number;
  today: number;
  logs: LoggedDay[];
  /** The onboarding declaration, worth a number for this metric.
   *  Omitted for the simulated cohort, which declares nothing and so
   *  behaves exactly as it did before this existed. */
  declaredBaseline?: number | null;
}): Progress {
  const { challenge: c, startDay, today, logs } = input;
  const duration = c.durationDays;
  const dayIndex = today - startDay;

  const baselineDays = baselineDaysFor(c);
  const baseline = observedBaseline(c, logs, dayIndex);
  const declared = c.target.kind === "relative_to_baseline"
    ? (input.declaredBaseline ?? null)
    : null;
  /* Measured beats declared the moment it exists. The declaration is
     a starting guess whose only job is to carry days 1..N — after
     that the app has watched the person and no longer has to ask. */
  const effectiveBaseline = baseline ?? declared;
  const byDay = new Map(logs.map((l) => [l.dayIndex, l]));

  const restAllowance = c.completionRule.restDaysAllowed;
  const isStreakRule = c.completionRule.kind === "longest_streak";

  /* Only days that have actually happened can be judged. Today counts
     as still open — a day is not a miss until it is over. */
  const lastSettledDay = Math.min(dayIndex - 1, duration - 1);
  const { current, longest, freezesUsed } = runStreak(
    byDay,
    Math.max(-1, Math.min(dayIndex, duration - 1)),
    restAllowance,
  );

  const days: DayCell[] = Array.from({ length: duration }, (_, d) => {
    const log = byDay.get(d);
    const isCalibration = d < baselineDays;
    const target =
      log?.targetThatDay ?? targetForDay(c, d, effectiveBaseline).value;

    let state: DayState;
    if (log) {
      state = log.isQualifying ? "hit" : "missed";
    } else if (d > dayIndex) {
      state = "future";
    } else if (d === dayIndex) {
      state = "today";
    } else {
      state = "skipped";
    }

    return {
      dayIndex: d,
      state,
      isCalibration,
      value: log?.value ?? null,
      target,
      pct: log ? log.pctOfTarget : null,
    };
  });

  /* Mark the misses the mechanic actually absorbed, so the grid shows
     a freeze as a freeze rather than as a failure. Replayed in day
     order against the same allowance the streak used. */
  if (restAllowance > 0) {
    let spent = 0;
    let chainAlive = false;
    for (const cell of days) {
      if (cell.dayIndex > lastSettledDay) break;
      if (cell.state === "hit") {
        chainAlive = true;
        continue;
      }
      if (
        (cell.state === "missed" || cell.state === "skipped") &&
        spent < restAllowance &&
        (chainAlive || !isStreakRule)
      ) {
        cell.state = "frozen";
        spent++;
      }
    }
  }

  const qualifyingDays = logs.filter((l) => l.isQualifying).length;
  const requiredDays = requiredDaysFor(c);

  let phase: Phase;
  if (dayIndex < 0) phase = "upcoming";
  else if (dayIndex >= duration) phase = "ended";
  else if (dayIndex < baselineDays) phase = "calibrating";
  else phase = "active";

  const todayCell =
    dayIndex >= 0 && dayIndex < duration
      ? {
          target: targetForDay(c, dayIndex, effectiveBaseline),
          logged: byDay.get(dayIndex) ?? null,
        }
      : null;

  const daysRemaining = Math.max(0, duration - Math.max(0, dayIndex));
  const complete = isComplete(c, logs);
  const stillPossible = isStreakRule
    ? complete || current + daysRemaining >= requiredDays
    : complete || qualifyingDays + daysRemaining >= requiredDays;

  return {
    phase,
    dayIndex,
    daysElapsed: Math.max(0, Math.min(dayIndex, duration)),
    daysRemaining,
    baseline,
    declaredBaseline: declared,
    effectiveBaseline,
    baselineDays,
    days,
    today: todayCell,
    qualifyingDays,
    requiredDays,
    restAllowance,
    restUsed: freezesUsed,
    isStreakRule,
    currentStreak: current,
    longestStreak: longest,
    complete,
    stillPossible,
  };
}

/* ── Copy ────────────────────────────────────────────────────────
   Live rule state in the participant's own numbers. The static
   `humanReadable` on the rule says what the deal is; this says where
   they stand in it, which is the part that makes a rule feel
   forgiving rather than merely lenient on paper. */
export function ruleStatus(p: Progress): string {
  if (p.complete) return "Done — you've met the rule";

  if (p.isStreakRule) {
    const freezesLeft = p.restAllowance - p.restUsed;
    const need = p.requiredDays - p.currentStreak;
    return [
      `${p.currentStreak}-day streak · ${need} more to finish`,
      freezesLeft > 0
        ? `${freezesLeft} freeze${freezesLeft === 1 ? "" : "s"} left`
        : "no freezes left",
    ].join(" · ");
  }

  const spare = p.days.length - p.requiredDays;
  const spareUsed = p.days.filter(
    (d) => d.state === "missed" || d.state === "skipped" || d.state === "frozen",
  ).length;
  const spareLeft = Math.max(0, spare - spareUsed);
  return [
    `${p.qualifyingDays} of ${p.requiredDays} days`,
    `${spareLeft} spare day${spareLeft === 1 ? "" : "s"} left`,
  ].join(" · ");
}

/** The daily ask BEFORE anything has been measured — the phrase a card
 *  or a preview shows to someone deciding whether to join.
 *
 *  A relative target has no number yet and inventing one would be a lie
 *  the tracker walks back on day four. But "Steps, set from your own
 *  baseline" answers "how much?" with a blank, which is worse. The size
 *  of the step-up IS knowable, so that is what gets said. */
export function dailyAskPlain(c: Pick<Challenge, "target" | "metric">): string {
  const meta = METRIC_META[c.metric];
  switch (c.target.kind) {
    case "relative_to_baseline":
      return `${Math.round(c.target.deltaPct * 100)}% more ${meta.label.toLowerCase()} than usual`;
    case "window":
      return `${c.target.min}–${c.target.max} hours' sleep`;
    case "absolute":
      return c.metric === "workouts_logged"
        ? c.target.value === 1
          ? "One workout"
          : `${c.target.value} workouts`
        : `${c.target.value} ${meta.unit}`;
  }
}

/** The daily ask as a NUMBER, for someone who has told us roughly how
 *  active they are.
 *
 *  dailyAskPlain answers "how much?" with "12% more than usual", which
 *  is the honest thing to say when nothing has been measured and also
 *  completely unjoinable — usual WHAT? A reader cannot decide whether
 *  they can do a challenge whose ask is expressed as a percentage of a
 *  number the app has not told them.
 *
 *  Given a declared baseline there is a real figure, so it gets said.
 *  "About" is not hedging: the number moves once the first days are
 *  measured, and promising a precision the challenge will revise is
 *  exactly the kind of small lie that costs the next number its
 *  credibility. Falls back to the percentage when nothing was
 *  declared. */
export function dailyAskConcrete(
  c: Pick<Challenge, "target" | "metric" | "completionRule">,
  baseline: number | null,
): string {
  if (c.target.kind !== "relative_to_baseline" || baseline === null) {
    return dailyAskPlain(c);
  }
  const meta = METRIC_META[c.metric];
  const { value } = targetForDay(c, 0, baseline);
  return c.metric === "steps"
    ? `About ${value.toLocaleString()} steps a day`
    : `About ${value} ${meta.unit} a day`;
}

/** What you physically do, in words a person already uses. "Active
 *  minutes" is a label on a device screen, not something anyone says. */
export function whatYouDo(metric: MetricId): string {
  switch (metric) {
    case "steps":
      return "Walk more than you normally would. The commute counts, errands count, a loop after dinner counts.";
    case "active_minutes":
      return "Move hard enough to notice it — a brisk walk, a class, a bike ride. It has to be ten minutes or more at a stretch.";
    case "workouts_logged":
      return "Do one workout and log it. A run, the gym, a class, a home session — the app only cares that you did one, not what it was.";
    case "sleep_hours":
      return "Get to bed in time to sleep seven to nine hours.";
    case "streak_days":
      return "Show up, day after day.";
  }
}

/** The daily ask, phrased for a person rather than for a schema. */
export function targetSentence(
  c: Pick<Challenge, "target" | "metric">,
  t: DailyTarget,
): string {
  const unit = METRIC_META[c.metric].unit;
  if (c.target.kind === "window") {
    return `Sleep between ${c.target.min} and ${c.target.max} ${unit}`;
  }
  if (c.metric === "workouts_logged") {
    return t.value === 1 ? "Log a workout" : `Log ${t.value} workouts`;
  }
  return `${t.value.toLocaleString()} ${unit}`;
}

/* ── The calibration days ────────────────────────────────────────
   THESE DAYS ARE SCORED, and the app used to hide it.

   While the baseline is still being measured there is no personalised
   target yet, so targetForDay falls back to the metric's safe floor
   and the screen showed "—" over the words "just log what you actually
   do". But logDay writes is_qualifying for every day from day one, and
   isComplete counts every qualifying log — so a calibration day counts
   toward the rule exactly like any other, against a bar the participant
   was never shown. Someone doing a normal Tuesday during the window
   could burn one of the misses the card promised them and have no way
   to know why.

   Two ways out: stop counting these days, or say that they count. The
   second is the better product — it means joining pays from day one
   rather than after a dead three-day wait — and it is also the honest
   one, so the copy moves rather than the scoring. The bar itself comes
   from qualifyingThreshold, the same function that does the scoring,
   never from a restatement of it here. */
export function calibrationBar(
  metric: MetricId,
  provisionalTarget: number,
): number {
  return qualifyingThreshold(metric, provisionalTarget, null);
}

/** The calibration bar as a number a person can aim at — the thing that
 *  belongs where "—" used to be. Only relative targets ever calibrate,
 *  so this is always a steps or active-minutes figure. */
export function calibrationSentence(
  metric: MetricId,
  provisionalTarget: number,
): string {
  const bar = Math.round(calibrationBar(metric, provisionalTarget));
  return `${bar.toLocaleString()} ${METRIC_META[metric].unit}`;
}

export function calibrationHint(
  metric: MetricId,
  baselineDays: number,
  provisionalTarget: number,
): string {
  const bar = Math.round(calibrationBar(metric, provisionalTarget));
  const clears =
    metric === "active_minutes"
      ? `${bar} minutes in one stretch clears it`
      : `${bar.toLocaleString()} steps clears it`;
  return `Day one counts. These first ${baselineDays} days go toward the rule like any other — and they're also what sets your goal from day ${baselineDays + 1}. ${clears}, which an ordinary day usually already does.`;
}

/** What a day has to clear to count, in one line, for the participant.
 *
 *  The number comes from the scoring function itself rather than being
 *  restated here. A person who logs 3,400 steps and watches the day
 *  not tick has been lied to by the app, and they will not trust the
 *  next number it shows them. */
export function qualifyingHint(
  metric: MetricId,
  target: number,
  baseline: number | null,
): string {
  const bar = qualifyingThreshold(metric, target, baseline);
  switch (metric) {
    case "sleep_hours":
      return "A night inside the 7–9h window counts. More isn't better.";
    case "workouts_logged":
      return "One logged workout counts.";
    case "steps":
      return `${Math.round(bar).toLocaleString()} steps counts as a real attempt — the bar is measured up from your own normal day, not from zero.`;
    case "active_minutes":
      return `${Math.round(bar)} minutes counts, in one stretch of 10 minutes or more.`;
    default:
      return `${Math.round(bar).toLocaleString()} counts as a real attempt.`;
  }
}
