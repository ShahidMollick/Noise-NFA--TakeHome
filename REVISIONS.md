# Revisions — from the design review

Everything below came out of reading the shipped screens as a user rather than
as the author. Grouped by what it fixes, ordered by signal per hour of work.

**Status: Tiers 1 and 2 are implemented, plus #13 (the onboarding question).
Tiers 3–5 and the two optional items are not.** Things that changed on contact
with the code are recorded at the bottom under *Amendments*, followed by a
second pass — *Cross-validation against the brief* — covering three gaps found
by re-reading the brief after the Tier 1–2 work landed.

The through-line: **the safety architecture is right and the legibility layer
is where it stops being understandable to a person.** Almost none of these
changes touch the generator's maths.

---

## Tier 1 — Comprehension. ~3h, no architectural change.

The user cannot currently answer "how much is this asking of me?" at the join
moment. Everything here fixes that.

### 1. Purpose label on every card

`metric → purpose`, spoken like a person. This is a rename, not a new axis.

| Purpose (user sees) | Metric (system uses) |
|---|---|
| Move more | `steps` |
| Push a bit harder | `active_minutes` |
| Train regularly | `workouts_logged` |
| Sleep better | `sleep_hours` |
| Just be consistent | `streak_days` |

The list is complete by construction — there is no sixth purpose because there
is no sixth thing a phone can see.

*Where:* `METRIC_META` in `src/domain/policy.ts` — add a `purpose` field
alongside `label`.

### 2. "Good if…" fit line

`mechanic → mode`. A pure lookup, no LLM, no hallucination surface.

| Mechanic | Good if… |
|---|---|
| `progression` | you want to build up gradually rather than start hard |
| `streak` | not breaking a chain is what keeps you honest |
| `accumulation` | your week is unpredictable and you'd rather chip away |
| `n_of_m` | you want room to miss days without losing it |
| `comeback_reset` | you're easing back in after a break |
| `team_total` | you'd rather not be doing this alone |
| `head_to_head` | a bit of competition actually helps you |

*Where:* `src/domain/mechanics.ts` — add `fitLine` next to `provenance`.

### 3. Names must be true to the rule

**The bug this fixes:** "Living Room Strolls — pace the hallway, circle the
apartment" sits directly above a rule that reads "the commute counts, errands
count." The name describes a place the rule does not check.

Rule: a name may describe **the act** or **the rule**. It may never describe a
setting, a time or a place the completion rule does not verify.

- ✅ "Nine Workouts, Any Nine" — states the rule
- ✅ "Five Days, A Bit More" — states the rule
- ❌ "Living Room Strolls" — claims a location nothing measures
- ❌ "Lights Out by Eleven" — claims a bedtime; the metric is hours slept

*Where:* the composer prompt in `src/composer/gemini.ts`, and the noun pools in
`src/composer/deterministic.ts`.

### 4. Absolute numbers on the card

"12% more steps than usual" is unjoinable — *usual what?* The detail screen's
4,000 → 4,480 table is the best component in the app and it's two taps too
late. Put a real number on the card, anchored to the declared baseline (see #14)
or to the city's typical day before that.

### 5. Reframe the slack as a commitment

`nOfMSentence()` currently ends "3 days can slide." Reads as permission to skip
before you've started.

- Now: *"Hit your goal on any 3 of 6 days — you choose which. 3 days can slide."*
- Better: *"Walk your goal on 3 days this week — any 3 you like."*

*Where:* `nOfMSentence()` in `src/domain/skeleton.ts:109`.

### 6. Context once, at the slate, never on the cards

Monsoon is a property of the week, not of any challenge. It's already stated
perfectly once ("rain forecast on 7 of the next 7 days") — putting it in all
four names spends the entire differentiation budget on the one thing they share.

Inside a card, context may appear only as **practical help**:
*"Corridors, malls and stairwells all count."* Help, not theme.

---

## Tier 2 — Slate composition. ~1h, mostly a sampling constraint.

The shipped Mumbai slate was three step challenges wearing different weather.

### 7. Four cards, four different **purposes**

Not four mechanics — four purposes. Under this rule the three-movement-cards
slate becomes impossible to generate.

### 8. Never two cards on the same metric

### 9. Mix commitment levels

At least one ≤7 days and one ≥14, so people can choose by how much of their
life they want to sign over rather than by theme.

### 10. Round the durations

`intBetween(rng, mechanic.minDuration, mechanic.maxDuration)`
(`src/domain/skeleton.ts:286`) emits 6-day and 17-day challenges. Snap to
**7 / 14 / 21**. Odd durations read as machine output and cost credibility for
nothing.

### 11. One recommendation, shown first

Four equal options is a decision. One plus three alternatives is a choice.

### 12. Grow the slate to 6–8, grouped by purpose

Safe **only after #1 and #7** land. The failure mode was never the count, it was
undifferentiated count: eight cards under five purpose headings scan faster than
four synonyms for walking.

⚠️ **Real cost:** more archetypes per week means evidence accrues more slowly
per archetype, and `DESIGN.md` already flags archetype granularity as unresolved.
6–8 is the ceiling; don't go to 15.

---

## Tier 3 — Journey. ~4h. Where habit is actually won or lost.

### 13. One question at onboarding: current activity level

> *"On a normal day, do you — barely move / walk a fair bit / train most days?"*

Three taps, and it cascades into everything:

- cards can show a **real number** → the join decision becomes answerable (#4)
- **day 1 has a goal** instead of a measurement notice
- calibration survives as a *correction* to a starting guess rather than a
  three-day void
- costs nothing against the data rule — self-declared at onboarding is what
  WHOOP and Fitbit both do on day one

Single highest-leverage change in this document.

### 14. A commitment step after Join

One screen: *"When will you do this?"* → time-of-day chip, optional reminder.

Not a UX nicety — **activation is the kill trigger in the health framework**, and
the participant flow currently does nothing to influence it. It also makes the
metric conditional: `activation | planned` vs `activation | no plan` is what
separates *"the concept is broken, kill it"* from *"we never asked them to plan."*

### 15. Something to do on day 1

Today's journey peaks at "Join this challenge" and lands on a tracker with
nothing to do until tomorrow. Log immediately after joining.

### 16. End-of-challenge recap → next

Currently a finished challenge is a grey row. Repeat rate is the north star and
the journey gives repeat nowhere to happen.

The screen: what you did vs your own day-0 baseline · one honest line
(*"9 of 13 — the rule wanted 10"*) · **one** specific next challenge, picked from
this week's slate by the metric they just ran and how they did.

### 17. Cap active challenges at 2

The moment Today holds five, it stops being an assignment and becomes a chore
list — and it poisons measurement, since someone spread across five cohorts
dilutes every one of them.

### 18. Demote "Your goal" from a permanent tab

Build-your-own is a once-in-a-while act, not a destination. It already lives at
the bottom of Discover, which is the right home. Neither Duolingo nor Strava
gives creation a tab.

### 19. Passive sync instead of typing

A "pull from phone" action filling steps/sleep from a simulated feed, clearly
labelled as simulated, manual as fallback. Real NFA is cross-device; daily
typing is a tax the real product wouldn't charge.

---

## Tier 4 — Safety and integrity. Mostly "keep doing this."

### 20. Preferences on cards. Conditions in the filter.

- ✅ *"Good if you want to build up gradually"* — a preference, safe to advertise
- ❌ *"Good if you're recovering from a knee injury"* — a clinical state

A card that markets itself to injured people is the failure the brief calls
fatal, and it inverts the architecture: injury currently **removes** mechanics
and **caps** targets. It must never become a recruiting line.

### 21. Split "recovery" into two words

- **"Easing back in after a break"** — post-Diwali, post-holiday. A legitimate
  purpose-mode, capped at easy. Already `comeback_reset`. Ship it.
- **"Recovering from an injury"** — clinical. Declaration at onboarding, silent
  filter, never a label.

### 22. Keep the filter explanation at slate level

The existing line — *"N other challenges ran this week that aren't a fit for
what you told us about your health"* — is correct and correctly placed. Keep it
there; never migrate it onto a card.

### 23. State the translation in build-your-own

Already handled by `reshapeNotice`. A system that quietly redefines someone's
goal is worse than one that says it changed it.

---

## Tier 5 — Operator

### 24. `/ops` should land on Decisions, not Overview

The brief asks an operator to open a screen and see *what to kill*. Same content,
but the console then argues for itself in the first three seconds.

---

## If there's time

### 25. Group challenges

A join code so N people share one instance, and the tracker shows
*"4 of 6 logged today."* **A showed-up counter, not a leaderboard** — a
leaderboard rewards overexertion and walks into the safety gate.

Closes the `team_total` hole (the mechanic exists; `gemini.ts:271` currently
forbids the LLM from mentioning teammates because there's no group model), and
answers a seed the brief hands you outright.

### 26. A leading indicator for repeat

Day-3 voluntary re-engagement as a fast proxy for repeat rate, re-fitted against
realised repeat so it doesn't drift into its own Goodhart failure. Already
identified in `DESIGN.md` as the thing another week would go after.

---

## The card, after all of this

```
SLEEP BETTER                          ← purpose (#1)
Seven Nights In Range           7d    ← name true to the rule (#3, #10)
Good if you want a chain to keep      ← mode as fit (#2)
────────────────────────────────
7–9 hours          6 nights in a row, 1 skip
```

Four lines, and a user knows **what it is**, **whether it's for them**, and
**whether they can do it** — the three things the shipped card can't tell them.

---

# Cross-validation against the brief

A second pass, re-reading the brief line by line against the code rather than
against memory. Three gaps, all now closed.

## Gap 1 — the fourth starter seed was inert, and the Tier-1 work made it worse

*"Bengaluru · office crowd · weekday — sedentary desk workers, 6pm energy."*

Two signals were computed and read by nobody: `timeOfWeek` (derived, typed,
stored, absent from `contextKey`, zero consumers) and `eveningSkew` (set by four
branches of real logic, never consulted). Weekday and weekend slates were
byte-identical. The only place `weekday` had ever surfaced was a naming bucket
— `["Weeknight", "After-Work", "Desk-Break", "6PM"]` — **deleted in this same
revision** when context came out of names. Correct for the name; it left the
signal orphaned.

`timeOfWeek` is now gone rather than wired up, and that is the interesting half
of the fix. The slate is seeded per ISO week and must be identical whenever it
is rendered; a weekday flag read from `new Date()` would have changed the four
challenges on offer depending on which day you opened the app. The seed isn't
really about the day of the week — it describes an audience whose only movable
hour is the evening, which *is* stable across a week. That is `eveningWindow`,
and it steers: off steps (a desk worker's step count is decided by their commute
before the day starts), onto active minutes (twenty minutes is what one free
hour holds), toward team totals and chains.

## Gap 2 — the headline claim had no on-screen evidence

`buildSlate` was called from exactly one page — a participant's own city, this
week. The brief's only explicit bar for part 1 is *"the same inputs on a
different week should give a genuinely different slate"*, and the only way to
see a second slate was to run a script in a terminal.

`/ops/slates` now takes any city and any week, shows the derived flags, the
slate, next week's slate beside it with the repeat count, and the full selection
trace. The four starter seeds are one click each. It never writes — a preview
that saved would let an operator browsing hypothetical weeks inject challenges
nobody was offered into the funnel the kill rule reads — and it uses the offline
composer, because an exploration tool that burns the free tier on slates nobody
will join breaks the app it exists to explain.

## Gap 3 — the post-Diwali mechanic was a coin flip on its own seed

`comeback_reset` is calendar-gated and is the entire answer to *"everyone's
overindulged and wants a reset"*. It appeared in **7 of 20** post-Diwali slates.
A mechanic that only exists when its trigger fires now takes the first slot when
it fires — **20 of 20** — and is an ordinary candidate thereafter, so the
diversity rules still stop it taking a second.

## The explainer rails

Not a gap, but the same problem one level up: a running prototype shows what it
decided and never why. The room either side of the handset now holds typed `i`
buttons — *how it was made*, *your number*, *what can't happen*, *how it's
judged* — collapsed until asked, opening into a flow diagram of the mechanism
behind that specific screen.

The diagrams are colour-coded by actor, and that is the point of them rather
than decoration: on the generation flow exactly one box is the model. If the
architecture ever drifts — if a model starts choosing metrics or numbers — the
diagram stops being able to tell the story, which is a useful thing for a
diagram to be unable to do.

## The health framework, with the arithmetic

The brief calls the definition of "doing well" the most important thing being
handed over. It already lived in code and in prose; what neither surface did was
put the **arithmetic next to the number it produced**.

The console now carries the same explainers as a strip above the numbers —
*what we measure*, *the kill rule*, *the loop back* — each with the live
constants as formula blocks and worked examples an operator can check the rule
against rather than believe:

- **Retired** — activation 31% < 40%, n=118 ≥ 50, 2 tiers ≥ 2, 4 weeks ≥ 2.
  All four clauses hold, so the concept is dead rather than mis-targeted.
- **Same activation, survives** — identical 31%, but one city tier. TUNE, not
  retire: the evidence can't separate a broken concept from a mis-aimed one.
- **Good numbers, killed on safety anyway** — score 0.73, 19% of participants
  at 2×+ target. Safety is checked before the kill rule and before the score.
- **A vs B** — 0.662 against 0.660. The composite *cannot tell them apart*; the
  too-easy guardrail can. That is the argument for why the score ranks a table
  and never decides anything, made in numbers instead of prose.

Every example was run through the real `verdict()` and `healthScore()` before
being written down. The first draft of the A/B pair claimed a ranking the
arithmetic doesn't produce — which is exactly the failure mode of a hand-written
explainer, caught only because it was checked against the code it describes.

The kill rule stays on the operator side and out of the participant rails. A
person deciding whether to join does not need to be told the conditions under
which their challenge gets deleted.

---

## Amendments — what changed on contact with the code

**Mechanic diversity had to become a hard rule too (extends #8).**
Making the metric rule hard freed the mechanic to repeat, and the very next
slate came back with two streak cards. Different purposes, identical
"Good if…" line — the same indistinguishability wearing a different hat. The
draw is now: fresh purpose *and* fresh mechanic → fresh purpose → whatever is
left. `src/domain/skeleton.ts`.

**Build-your-own durations are deliberately NOT snapped (#10 does not apply).**
`authoring.ts` clamps the timeframe the *user asked for* — "this month" → 30
days. The argument for whole weeks was that an arbitrary machine-picked 17 is
inexplicable; a duration the person chose themselves is not arbitrary, and
rounding it would be the system overruling them for tidiness. Slates snap,
authored challenges don't.

**The diversity rule silently neutralised the localisation.**
Four metrics are actually generatable, the slate holds four, and purpose
diversity became a hard rule — so every slate contained every metric exactly
once and `contextMetricPenalty` had nothing left to decide. Measured over 20
weeks, the Mumbai-monsoon metric mix was *identical* to a clear week: the
localisation still ran, still computed sensible numbers, and could no longer
change anything a reader would see. Context now chooses how HARD a metric is
rather than whether it appears, which is the better product answer anyway —
monsoon shouldn't delete walking from the app, it should make this week's
walking challenge shorter and gentler. `contextDifficultyTilt`, `mechanics.ts`.

**Two naming defects the new rule caught in its own vocabulary.**
`"Lights-Out"` was in the sleep word pool — a bedtime claim over a metric that
counts hours slept, which is the exact failure the rule exists to stop, sitting
in the code that was supposed to enforce it. And the counted form produced
"Five Minutes Days" / "Five Day Days", so it now has its own participle list
rather than reusing nouns picked to sit beside a mechanic word.
`src/composer/deterministic.ts`.
