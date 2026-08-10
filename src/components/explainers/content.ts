import type { ExplainerItem } from "./types";

/* ════════════════════════════════════════════════════════════════
   WHAT EACH SCREEN EXPLAINS

   Content only — the rail decides how it looks. Written so that a
   reader can check every claim against the screen it sits beside: if
   a panel says the model writes two fields, the card next to it has
   to be explicable without the model writing anything else.

   These describe the code as it is. When the pipeline changes, these
   are wrong until they are edited, which is the correct amount of
   friction for a diagram that claims to describe an architecture.
   ════════════════════════════════════════════════════════════════ */

const SAFETY: ExplainerItem = {
  id: "safety",
  kind: "safety",
  side: "right",
  title: "The gates",
  headline: "What this system cannot emit",
  blurb:
    "Both of the brief's gates are types and arithmetic rather than instructions in a prompt. There is no branch anywhere that rejects a crash diet — a crash diet has no way to be expressed.",
  flow: [
    {
      actor: "gate",
      label: "Metric is a closed enum of five",
      note: "steps · active minutes · workouts · sleep · streak days. Anything a phone can't see is unrepresentable, so it can't be named by the generator, by a user, or by a hallucinating model.",
    },
    {
      actor: "gate",
      label: "Never more than +20% over your own normal",
      note: "Targets are relative to a baseline measured from you. There is no legal path through the target computation that produces \"run 20km every day\".",
    },
    {
      actor: "gate",
      label: "Rest days are structural past a week",
      note: "A challenge longer than 7 days with no rest allowance fails validation. Training-load metrics also cap how many days a week may be demanded.",
    },
    {
      actor: "gate",
      label: "No all-or-nothing rules",
      note: "requiredDays must be less than durationDays. A rule you can only pass with a perfect run is rejected as non-inclusive.",
    },
    {
      actor: "code",
      label: "Declared constraints clamp it further",
      note: "Injury, cardiac or pregnancy caps the ramp to 5–8%, forces difficulty to easy, and removes ramping and head-to-head entirely.",
    },
  ],
  footnote:
    "Every challenge — generated, user-authored or model-dressed — passes validate() before it can be stored or shown.",
};

const SCORING: ExplainerItem = {
  id: "scoring",
  kind: "measure",
  side: "right",
  title: "Scoring a day",
  headline: "What makes a day count",
  blurb:
    "A phone logs steps whether or not you joined anything. If a qualifying day were simply \"value above zero\", every step challenge would report near-100% activation and the metric would measure nothing.",
  flow: [
    { actor: "user", label: "You log a value for the day" },
    {
      actor: "code",
      label: "Floor = ambient + half the distance to target",
      note: "Half the gap the challenge is asking you to travel, not half the distance from zero. Always above passive accrual, always below the target — so hitting your goal always counts.",
    },
    {
      actor: "gate",
      label: "Under the floor → the day doesn't tick",
      note: "Sleep must land inside 7–9 hours; more is not better. Active minutes need one unbroken stretch of ten.",
    },
    {
      actor: "code",
      label: "Freezes absorb a miss without extending the chain",
      note: "A freeze preserves a streak but never earns a day you didn't do — otherwise the streak counts days you were absent.",
    },
    {
      actor: "data",
      label: "Written to an append-only log",
      note: "Nothing is aggregated at write time. Every operator number is derived at read time, so changing the definition of \"healthy\" is a code edit rather than a migration.",
    },
  ],
  footnote:
    "The number shown to you comes from the same function that does the scoring. An app that shows one bar and scores another loses the next number too.",
};

const PERSONALISE: ExplainerItem = {
  id: "personalise",
  kind: "personalise",
  side: "left",
  title: "Your number",
  headline: "Where your daily goal comes from",
  blurb:
    "Nobody is asked to beat an average person. Every relative target is a bounded step up from what you already do — which also solves the cold start, because the challenge measures its own baseline.",
  flow: [
    {
      actor: "user",
      label: "What you said at onboarding",
      note: "Mostly sitting / on your feet / training most days. Three taps, so a card can show a real figure instead of a percentage of a number you've never been told.",
    },
    {
      actor: "code",
      label: "A conservative starting baseline",
      note: "Pinned at the low end of each band. A guess that's too low is a mild disappointment you beat; too high is a target you miss on day one and never come back from.",
    },
    {
      actor: "code",
      label: "+12% / 15% / 20% by difficulty",
      note: "8% used to be the easy step and it sat inside ordinary daily variance — you'd clear or miss it for reasons unrelated to having joined.",
    },
    {
      actor: "gate",
      label: "Clamped to the metric's safe floor and ceiling",
    },
    {
      actor: "data",
      label: "Your first days are measured",
      note: "Median, not mean — one airport day of 20,000 steps would otherwise set a bar you can't live with for a fortnight.",
    },
    {
      actor: "code",
      label: "The measurement replaces the guess",
      note: "And those days still count toward the completion rule, so nothing is on hold while it measures.",
    },
  ],
};

const GENERATE: ExplainerItem = {
  id: "generate",
  kind: "generate",
  side: "left",
  title: "How this week was made",
  headline: "Four challenges, no one handwriting them",
  blurb:
    "The model proposes nothing. A deterministic engine composes a complete challenge — metric, duration, target, rule, difficulty — and hands the finished object to a model that is allowed to write two strings.",
  flow: [
    {
      actor: "signal",
      label: "City, tier, month, ISO week",
      note: "The week number is the seed, which is what makes a different week a genuinely different slate rather than the same three reworded.",
    },
    {
      actor: "signal",
      label: "Live weather, air quality, festival calendar",
      note: "Cached 3h / 1h / 30d. No user data reaches this step — that's the brief's hard constraint, and it's why the generator runs on public inputs only.",
    },
    {
      actor: "code",
      label: "Context flags",
      note: "Outdoor viable? Mornings blocked by AQI? Is the movable hour the evening? Which festival is this?",
    },
    {
      actor: "code",
      label: "Filter the mechanic library",
      note: "Each mechanic declares its own preconditions, so selection is predicate evaluation rather than a judgment made at runtime.",
    },
    {
      actor: "code",
      label: "Weighted draw",
      note: "Health weights from last week's outcomes × context bias × novelty exclusion, under a hard rule: one purpose each, and a mix of short and long.",
    },
    {
      actor: "code",
      label: "A complete skeleton",
      note: "Metric, duration, target spec, completion rule, difficulty. Every number is decided here, before any model has been called.",
    },
    {
      actor: "llm",
      label: "Name and pitch — nothing else",
      note: "The composer's type signature receives a finished skeleton and returns { name, pitch }. It is never given the opportunity to return a metric or a number.",
    },
    { actor: "gate", label: "validate() before anything is shown" },
  ],
  footnote:
    "Delete the model entirely and the slate still generates — safe, varied and trackable, with duller names. That's the test the architecture is built to pass.",
};

const AUTHORING: ExplainerItem = {
  id: "authoring",
  kind: "generate",
  side: "left",
  title: "Free text in",
  headline: "How a sentence becomes a joinable challenge",
  blurb:
    "The model reads the goal. It does not decide what happens to it — its answer is cross-checked against keyword evidence, and the two sets of risk flags are unioned rather than either being trusted alone.",
  flow: [
    { actor: "user", label: "“I want to move more with my team after work”" },
    {
      actor: "llm",
      label: "Intent parse",
      note: "Which metric, how intense, is it social, does it carry risk. Asked for a metric without the enum constraint, the model once returned “minutes of indoor air-purified yoga” — fluent and untrackable.",
    },
    {
      actor: "code",
      label: "Reconciled against keyword evidence",
      note: "The same input returned workouts on one call and sleep on the next, same model, same minute. Anything safety-critical downstream of that variance is a coin flip.",
    },
    {
      actor: "gate",
      label: "Untrackable → refuse. Unsafe → reshape.",
      note: "“Feel more grateful” has no metric and is declined with a suggestion. “Lose 10kg this month, hardcore” is rebuilt around the activity underneath it.",
    },
    {
      actor: "code",
      label: "The same skeleton pipeline as the weekly slate",
      note: "Build-your-own is not a second product — it's the same challenge object reached through a different door, and it lands in the identical tracker.",
    },
    { actor: "llm", label: "Name and pitch" },
    {
      actor: "user",
      label: "Told, verbatim, what changed",
      note: "A system that quietly redefines someone's goal is worse than one that says it changed it.",
    },
  ],
};

const MEASURE_SLATE: ExplainerItem = {
  id: "measure-slate",
  kind: "measure",
  side: "right",
  title: "What joining does",
  headline: "Why finishing is a vote",
  blurb:
    "The challenge is not the product; the habit is. A challenge with 90% completion and no repeat joins entertained someone for a week and returned them to baseline.",
  flow: [
    { actor: "user", label: "You join" },
    {
      actor: "data",
      label: "A 48-hour activation window opens",
      note: "Two days, so one busy evening doesn't score you as failed-to-start.",
    },
    {
      actor: "code",
      label: "Funnel: joined → activated → midpoint → completed → repeat",
      note: "Derived at read time from the same log a real join writes. There is no privileged copy of the data.",
    },
    {
      actor: "gate",
      label: "Low activation kills the concept",
      note: "Every other failure is fixable — a weak pitch, a target that's too high, a window that's too long. People who joined and then could not start is the one you cannot tune your way out of.",
    },
    {
      actor: "code",
      label: "Archetype weights steer next week's draw",
      note: "Which is why finishing this one is a vote on the kind of challenge that gets built next.",
    },
  ],
  footnote:
    "The north star is repeat rate, not joins. Joins, DAU and total minutes all go up when you do the wrong thing.",
};

const ONBOARDING: ExplainerItem = {
  id: "onboarding",
  kind: "personalise",
  side: "left",
  title: "Why we ask",
  headline: "Three questions, and what each one buys",
  blurb:
    "There is no account and no email. What's collected is exactly what the policy layer reads — nothing is gathered for its own sake.",
  flow: [
    {
      actor: "user",
      label: "Your city",
      note: "Challenges are built from your weather, air quality and festival calendar. An arbitrary place snaps to the nearest city the health engine can segment on.",
    },
    {
      actor: "user",
      label: "How much you move on a normal day",
      note: "Optional. It buys a real number on every card instead of a percentage, and a goal on day one instead of a three-day measurement notice.",
    },
    {
      actor: "user",
      label: "Anything to work around",
      note: "Only ever makes a challenge gentler: it caps every target, forces difficulty to easy, and removes ramping and head-to-head.",
    },
    {
      actor: "gate",
      label: "Declared conditions filter — they never advertise",
      note: "A card that recruited people with an injury would invert the whole arrangement, so constraints silently remove challenges and are never a selling line.",
    },
  ],
};

/** Which panels sit beside which screen. */
export function explainersFor(pathname: string): ExplainerItem[] {
  if (pathname.startsWith("/discover")) return [GENERATE, MEASURE_SLATE, SAFETY];
  if (pathname.startsWith("/goal")) return [AUTHORING, SAFETY];
  if (pathname.startsWith("/c/")) return [PERSONALISE, SAFETY, SCORING];
  if (pathname.startsWith("/today")) return [PERSONALISE, SCORING];
  if (pathname.startsWith("/onboarding")) return [ONBOARDING, SAFETY];
  return [];
}
