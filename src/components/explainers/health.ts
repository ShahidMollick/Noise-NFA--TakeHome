import type { ExplainerItem } from "./types";

/* ════════════════════════════════════════════════════════════════
   THE CHALLENGE-HEALTH FRAMEWORK, AS AN EXPLAINER

   The brief calls the definition of "doing well" the most important
   thing being handed over. It already lives in code (health/framework.ts)
   and in prose (/ops/framework) — what neither surface does is put the
   ARITHMETIC next to the number it produced, with a worked example an
   operator can check the rule against.

   Every threshold quoted here is the live constant, and every worked
   example was run through the real verdict() and healthScore() before
   being written down — the first draft of the A/B example claimed a
   ranking the arithmetic doesn't produce, which is precisely the kind
   of thing a hand-written explainer gets wrong. If a number in this
   file disagrees with framework.ts, this file is the one that's wrong.
   ════════════════════════════════════════════════════════════════ */

const FRAMEWORK: ExplainerItem = {
  id: "framework",
  kind: "measure",
  side: "right",
  title: "What we measure",
  headline: "Four metrics, four different jobs",
  blurb:
    "Deliberately not one number. The reframe underneath all of it: the challenge is not the product, the habit is. A challenge with 90% completion and no repeat joins entertained someone for a week and returned them to baseline.",
  flow: [
    {
      actor: "data",
      label: "NORTH STAR — repeat rate",
      note: "Did this participant come back for another challenge? The only metric that measures habit formation, which is the whole strategic bet. Also the slowest: unobservable until a challenge has ended and a re-join window has passed.",
      formula: "repeatRate = participants who joined again / participants who finished the window",
    },
    {
      actor: "gate",
      label: "KILL TRIGGER — activation rate",
      note: "Did people who joined actually start? 48-hour window, and a \"start\" is half the distance to that day's target, not all of it — asking for 100% collapses activation into completion and destroys its diagnostic value.",
      formula: "activated = made a real attempt within 2 days of max(join, start)\nreal attempt = value ≥ 50% of the way from ambient to that day's target",
    },
    {
      actor: "code",
      label: "DIAGNOSTICS — midpoint survival, median % of target, completion",
      note: "These never decide anything on their own; they say WHAT to fix. Completion is scored against a BAND (35–70%), not maximised — both ends are failures, and above the band means nobody was stretched.",
      formula: "scoreCompletion(r) = 1                    if 0.35 ≤ r ≤ 0.70\n                  = r / 0.35             if r < 0.35\n                  = 1 − (r − 0.70)/0.30  if r > 0.70",
    },
    {
      actor: "gate",
      label: "GUARDRAILS — too-easy drift, overshoot",
      note: "These catch the system gaming its own objective, and they outrank a good score.",
      formula: "tooEasy   : activation ≥ 90% AND completion ≥ 85%\novershoot : ≥15% of participants exceeding target by 2×+",
    },
    {
      actor: "code",
      label: "The composite score, weighted",
      note: "Repeat carries the most because it is the north star; completion the least because on its own it rewards challenges that are too easy. The score ranks a table — it never triggers a decision.",
      formula:
        "score = 0.35 × repeatRate\n      + 0.30 × activationRate\n      + 0.25 × midpointSurvival\n      + 0.10 × scoreCompletion(completionRate)",
    },
  ],
  examples: [
    {
      title: "A — everyone finishes, nobody comes back",
      rows: [
        { label: "activation", value: "92%   × 0.30 = 0.276" },
        { label: "midpoint survival", value: "95%   × 0.25 = 0.238" },
        { label: "completion", value: "88% → scored 0.40 × 0.10 = 0.040" },
        { label: "repeat", value: "31%   × 0.35 = 0.109" },
        { label: "composite", value: "0.662" },
      ],
      outcome:
        "TUNE — flagged TOO_EASY. 92% activation and 88% completion clear both guardrail thresholds, so almost nobody was stretched. Note the completion term: 88% scores 0.40, not 1.0, because it is above the band.",
      outcomeTone: "bad",
    },
    {
      title: "B — half of them drop out, most of them return",
      rows: [
        { label: "activation", value: "61%   × 0.30 = 0.183" },
        { label: "midpoint survival", value: "50%   × 0.25 = 0.125" },
        { label: "completion", value: "44% → scored 1.00 × 0.10 = 0.100" },
        { label: "repeat", value: "72%   × 0.35 = 0.252" },
        { label: "composite", value: "0.660" },
      ],
      outcome:
        "PROMOTE — repeat ≥60% and activation ≥60%. This is the habit the product is betting on. Note that the composite cannot tell A and B apart: 0.662 against 0.660. The guardrail separates them, which is exactly why the score ranks a table and never decides anything.",
      outcomeTone: "good",
    },
  ],
  footnote:
    "What we deliberately do NOT measure: joins as success, DAU, total minutes logged. Every one of them goes up when you do the wrong thing.",
};

const KILL_RULE: ExplainerItem = {
  id: "kill-rule",
  kind: "kill",
  side: "right",
  title: "The kill rule",
  headline: "The one condition on which a challenge is retired",
  blurb:
    "Low activation, corroborated. People wanted it — they joined — and then could not start. Every other failure is fixable by changing something; this one isn't, which is why it is the only one that kills.",
  flow: [
    {
      actor: "gate",
      label: "All four clauses must hold",
      formula:
        "activationRate  <  0.40\njoins           ≥  50\ntiersObserved   ≥  2\nweekInstances   ≥  2",
      note: "Miss any of the last three and the verdict is TUNE, not RETIRE — the failure is real but unproven, and the note says so on the console.",
    },
    {
      actor: "code",
      label: "Why n ≥ 50",
      note: "Never kill on noise. Below the threshold the verdict is KEEP with the reason stated as insufficient evidence, so an archetype is never quietly deleted for being new.",
    },
    {
      actor: "code",
      label: "Why 2 city tiers",
      note: "A challenge that thrives in metros and dies in smaller cities is a TARGETING problem, not a dead concept. Killing on the aggregate deletes something that works for half the user base.",
    },
    {
      actor: "code",
      label: "Why 2 week instances",
      note: "So a single bad instance — a festival clash, an app outage, a heatwave — cannot condemn an archetype that is otherwise fine.",
    },
    {
      actor: "gate",
      label: "Safety outranks the kill rule, and the score",
      note: "The overshoot guardrail is checked first. A challenge with an excellent score and 15% of participants doing 2× target is sent to REVIEW regardless of how well it performs.",
    },
  ],
  examples: [
    {
      title: "Retired — the concept doesn't work",
      rows: [
        { label: "activation", value: "31%  < 40%", verdict: "pass" },
        { label: "joins", value: "118  ≥ 50", verdict: "pass" },
        { label: "city tiers", value: "2  ≥ 2", verdict: "pass" },
        { label: "week instances", value: "4  ≥ 2", verdict: "pass" },
      ],
      outcome:
        "RETIRE. Two thirds of the people who joined never made a first attempt, in both metros and tier-2, across four weeks. Not a target problem — the archetype is excluded from generation.",
      outcomeTone: "bad",
    },
    {
      title: "Same activation, survives",
      rows: [
        { label: "activation", value: "31%  < 40%", verdict: "pass" },
        { label: "joins", value: "94  ≥ 50", verdict: "pass" },
        { label: "city tiers", value: "1  ≥ 2", verdict: "fail" },
        { label: "week instances", value: "3  ≥ 2", verdict: "pass" },
      ],
      outcome:
        "TUNE, not retire. It has only ever run in metros, so the evidence can't tell a broken concept from one aimed at the wrong segment. Check targeting first.",
      outcomeTone: "neutral",
    },
    {
      title: "Good numbers, killed on safety anyway",
      rows: [
        { label: "activation", value: "78%" },
        { label: "repeat", value: "64%" },
        { label: "score", value: "0.73" },
        { label: "participants ≥2× target", value: "19%  ≥ 15%", verdict: "fail" },
      ],
      outcome:
        "REVIEW. This is a health product: people massively exceeding target is an overexertion signal, not a win. Safety is checked before anything else in the decision policy.",
      outcomeTone: "bad",
    },
  ],
  footnote:
    "Retiring is an archetype-level decision, not a challenge-level one — it removes mechanic × metric × difficulty from future generation. An operator can override in both directions, and overrides stay on the board rather than vanishing once taken.",
};

const CLOSED_LOOP: ExplainerItem = {
  id: "closed-loop",
  kind: "measure",
  side: "right",
  title: "The loop back",
  headline: "How last week's outcomes change next week's slate",
  blurb:
    "This is the part with no human in it. Health weights are read straight into the generator's weighted draw, so an archetype that keeps failing to activate is sampled less often and eventually not at all.",
  flow: [
    { actor: "data", label: "Outcomes from every instance of an archetype" },
    {
      actor: "code",
      label: "A weight per archetype",
      formula: "weight < 0.05  →  excluded from the candidate pool entirely",
    },
    {
      actor: "code",
      label: "Multiplied into the draw",
      formula: "w = healthWeight × contextPenalty × mechanicBoost × difficultyTilt",
    },
    {
      actor: "user",
      label: "Operator overrides sit on top",
      note: "A human decision beats the automatic rule in both directions — retire something the data hasn't condemned, or keep something the kill rule wants gone because the fix is targeting rather than deletion.",
    },
  ],
  footnote:
    "The honest limitation: repeat rate needs two to five weeks to observe and the generator refreshes weekly, so in practice the fast half of this loop is optimising activation — the exact metric the too-easy guardrail exists to protect against. That guardrail is a brake, not a steering wheel.",
};

export function opsExplainersFor(pathname: string): ExplainerItem[] {
  if (pathname.startsWith("/ops/decisions")) return [KILL_RULE, FRAMEWORK];
  if (pathname.startsWith("/ops/framework")) return [FRAMEWORK, KILL_RULE, CLOSED_LOOP];
  if (pathname.startsWith("/ops/archetypes")) return [FRAMEWORK, KILL_RULE, CLOSED_LOOP];
  if (pathname.startsWith("/ops/safety")) return [KILL_RULE];
  if (pathname.startsWith("/ops/slates")) return [CLOSED_LOOP];
  if (pathname.startsWith("/ops/segments")) return [KILL_RULE];
  if (pathname === "/ops") return [FRAMEWORK, KILL_RULE, CLOSED_LOOP];
  return [];
}

/** The participant-facing subset. A person deciding whether to join
 *  does not need the composite score, but "what does finishing this
 *  actually do" is a fair question and the answer is unusually
 *  concrete here. */
export { FRAMEWORK, KILL_RULE, CLOSED_LOOP };
