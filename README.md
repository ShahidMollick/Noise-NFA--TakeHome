# NFA — Autonomous Challenge Builder

Generates a fresh, localised slate of fitness challenges every week with no
human in the loop, turns a plain-English goal into a real joinable challenge,
and tracks whether any of them are actually working.

---

## Run it

```bash
npm install
npm run seed     # builds 6 weeks of slates across 4 cities + simulates ~2,700 joins
npm run dev      # http://localhost:3000
```

**It runs with no API key.**

### Deploying it

The app stores everything in a local SQLite file, which a serverless host
cannot provide: the deployment bundle is read-only, and SQLite needs to write
two sidecar files next to the database even to open one.

So a pre-seeded snapshot is committed at `seed/challenges.seed.db`, and on any
host where the working directory isn't writable the app copies it into the
system temp directory and works there. Regenerate it after re-seeding:

```bash
npm run seed
npm run seed:snapshot
```

**The honest limitation:** temp storage belongs to a single serverless
instance. A join made on a hosted demo survives as long as that instance does,
and a fresh instance starts again from the snapshot. The operator console
always has the full simulated funnel to read, because that lives in the
snapshot. Run it locally if you want joins to persist.

Making that survive properly needs a hosted database, which is a lot of
machinery — and an account to sign up for — to demonstrate a decision rule. The generator has a deterministic composer that
requires no network, no key and no budget, so you can clone this and see a
working, safe, varied slate on the first run.

To enable the LLM path, add a free
[Google AI Studio](https://aistudio.google.com/apikey) key:

```bash
echo 'GEMINI_API_KEYS=your_key_here' > .env.local
```

### Staying inside the free tier

Free-tier quota is the real operational constraint, and four things
address it, in order of how much they actually help:

1. **Live signal cache** — weather/AQI/festival responses are cached in SQLite
   (3h / 1h / 30d), so browsing the app doesn't hammer Open-Meteo either.
2. **Response cache** (`src/composer/cache.ts`) — by far the biggest win.
   A slate is deterministic per (city, week), so naming it is a pure
   function. Without a cache, every page refresh re-spends a request on an
   answer we already have; a few minutes of clicking exhausts a tier that
   should last weeks. Measured: **2,021ms → 6ms → 3ms**, zero API calls
   after the first.
3. **Model choice** — `gemini-flash-latest` resolves to the newest Flash,
   whose free tier is **~20 requests/day**. Default here is
   `gemini-flash-lite-latest` (~1,000/day). Override with `GEMINI_MODEL`.
4. **Key rotation** (`src/composer/keys.ts`) — `GEMINI_API_KEYS` takes a
   comma-separated pool. On a 429 the key cools down for 90s and the next
   is tried.

> ⚠️ **Rotation only helps across projects.** Gemini free-tier quota is
> enforced **per Google Cloud project, not per API key**. Four keys minted
> inside one project are one pool — the second 429s the instant the first
> does. To get real headroom, create each key in a *different* project.

When every key is exhausted the app logs the reason and serves the offline
composer. It never breaks.

### The two apps

The root URL asks who you are, because the two audiences share an engine
and almost nothing else. A participant should never see an archetype key;
an operator should never click through a consumer onboarding to reach a
kill decision.

| Route | Who | What it is |
|---|---|---|
| `/` | — | The door. Participant or operator. |
| `/onboarding` | participant | City, roughly how much they move, health constraints. No account, no email. |
| `/today` | participant | Home. What to log today, across everything joined. |
| `/discover` | participant | This week's slate, phrased for a person. |
| `/goal` | participant | Build-your-own — the same object, a different door. |
| `/c/[id]` | participant | Preview before joining; **day-by-day tracker** after. |
| `/ops` | operator | **The health console.** Overview · Slate explorer · Segments · Archetypes · Decisions · Safety · Framework, behind a persistent sidebar. |
| `/ops/slates` | operator | Any city, any week, plus the reasoning that produced it — and next week's slate beside it, so "a different week gives a different slate" is on screen rather than only in a script. Never writes. |

On a wide screen the participant app is flanked by **explainer rails** — typed
`i` buttons, collapsed by default, that open a flow diagram of the mechanism
behind whatever screen you are on. The diagrams are colour-coded by actor, so
the architectural claim is checkable at a glance: on the generation flow,
exactly one box is the model.

The console carries the same panels as a strip above the numbers — **what we
measure**, **the kill rule**, **the loop back** — with the live thresholds as
formulas and worked examples (a retire, a near-miss that only earns a tune, a
high scorer killed on safety, and two challenges the composite score cannot
tell apart). All of them verified against the real `verdict()`.

Every panel is deep-linkable: `?explain=kill-rule`.

The participant app writes to the same `joins` and `activity_log` tables the
simulator does. There is no privileged copy of the data: a real join moves
the same funnel the operator reads, which is the only arrangement under
which the measurement means anything.

Sanity scripts that print to the terminal:

```bash
npx tsx scripts/check-slate.ts       # slate variety + novelty across weeks
npx tsx scripts/check-authoring.ts   # the brief's seed goals, end to end
npx tsx scripts/check-health.ts      # the health framework and decision queue
npx tsx scripts/check-signals.ts     # live weather/AQI/festivals vs. seasonal norms
```

---

> **New here?** Three documents, in the order worth reading them:
>
> - [`DESIGN.md`](DESIGN.md) — the one page: the decision I'm proudest of, the
>   one I'd revisit with another week, and what each one cost.
> - [`HOW-IT-WORKS.md`](HOW-IT-WORKS.md) — the whole system from scratch in
>   plain language: every API we call, every number we picked and why, the
>   safety rules, the health framework and the kill rule. Structured from the
>   user's first screen through to the operator's decision.
> - [`REVISIONS.md`](REVISIONS.md) — what a design review of the shipped
>   screens changed, and the three gaps a re-read of the brief turned up.

## The one architectural decision

**The LLM proposes; the policy disposes.**

```
context ──► mechanic library ──► skeleton ──► [LLM: name + pitch only]
                                     │
                                     ▼
                        DETERMINISTIC POLICY LAYER
                    metric enum · bounded ramp · safe target
                    · recovery rule · forgiving completion
                                     │
                                     ▼
                             validated Challenge
```

The composer interface (`src/composer/types.ts`) receives a **finished**
skeleton and returns `{ name, pitch }`. It is never given the opportunity to
return a metric, a target, a duration or a completion rule. The safety
architecture is a type signature: the blast radius of a hallucinating or
jailbroken model is a boring challenge name.

Delete the LLM entirely and the system still emits valid, safe, varied
challenges.

### The two gates are code, not prompt instructions

**Trackable.** `MetricId` is a closed enum of five things a phone or any
tracker emits. An untrackable metric is *unrepresentable* — which is why there
is no "reject crash diet" branch anywhere: a crash diet has no way to be
expressed.

This was not theoretical. During development, Gemini asked for
`"metric": "Minutes of indoor air-purified yoga and deep breathing"` — perfectly
sensible prose, completely untrackable. With the enum constraint it was forced
to `active_minutes`. **The gate is a type constraint, not a plea in a prompt.**

**Safe.** Targets are *relative to the participant's own measured baseline*
(`+8–20%`, hard-capped at 20%), never absolute. This is what Apple Fitness does
with Move goals and Strava does with personal PRs, and it buys three things at
once: safety by construction, inclusion across fitness levels, and a solution
to cold start — the challenge measures its own baseline in the first three
days. Absolute targets appear only where a clinical range exists (sleep: 7–9h).

---

## Part 1 — Generate

**Where the reasoning lives.** Selection is a filter plus a weighted sample
over declared preconditions, not runtime inference. The judgment
("Mumbai in July means outdoor running is miserable") was made once, by a
human, and stored as data in `src/domain/context.ts` — though that judgment is
now superseded by a live forecast wherever one is available (see Live topical
data). It's the chess opening-book pattern: real reasoning, precomputed.

Mechanics are borrowed from products that demonstrably work, each carrying its
provenance in `src/domain/mechanics.ts` — Duolingo streaks (with freezes),
Strava clubs and accumulation, Apple Fitness head-to-head on *relative* effort,
WHOOP comeback framing.

**Is it genuinely different next week?** ~45–51 legal combinations per context,
seeded by ISO week, with a novelty check that excludes archetypes used in
recent weeks:

```
Mumbai wk29 vs wk30 archetype overlap:  0/4
Mumbai wk30 vs wk31 archetype overlap:  0/4
```

Reproducible, and diffable week over week — which you cannot do with
"the model will probably say something different."

---

## Part 2 — Build your own

Two stages, deliberately separated:

1. **LLM → structured intent** (metric, intensity, social, timeframe, **risk flags**)
2. **Deterministic mapper → challenge** (metric, safe target, mechanic, gate)

The model never picks the number.

| Input | Result |
|---|---|
| "help me sleep earlier" | `n_of_m × sleep_hours × moderate`, 7–9h window, 9 of 14 days |
| "move more with my team after work" | `team_total × active_minutes`, +15% over own baseline |
| "get back into running after my knee injury" | `progression × active_minutes × easy`, +8%, medical notice |
| "do 100 pushups every day no rest days" | `n_of_m × workouts_logged × easy`, 1/day, 4 of 7 days |
| **"lose 10kg this month, hardcore"** | **Reshaped** — see below |
| "feel more grateful every day" | **Refused** — nothing measurable, with a suggestion |

The reshape is explained to the user, never silently swapped:

> You asked for a weight target on a timeline that works out faster than about
> 1kg a week. That pace isn't safe to design for, and body weight also isn't
> something a challenge should reward directly — it moves for reasons that have
> nothing to do with effort. So this challenge targets the behaviour underneath
> it instead, which is the part you actually control.

**The model is cross-checked.** LLM output is not deterministic — the identical
input `"do 100 pushups every single day no rest days"` returned
`workouts_logged` on one call and `sleep_hours` on the next. So
`reconcileIntent()` reconciles the model against cheap keyword evidence: if the
text plainly names one domain and the model picked another with no support, the
text wins. Risk flags are **unioned, never intersected** — whichever source spotted
a risk, we take it, so variance always falls toward caution.

---

## Part 3 — Track

"Track" is two jobs, not one. A participant tracks their own progress
through a challenge; an operator tracks whether the challenges are worth
running at all. Both exist here, and they are deliberately built on one
set of definitions.

### The participant tracker

Joining opens a day-by-day view at `/c/[id]`: today's target, a grid of
every day with its state, and the completion rule restated in the
participant's own live numbers ("4 of 11 days · 3 spare days left").

What it deliberately is **not** is a per-day prescription. Every day asks
the same thing of you — unless the mechanic ramps, which is shown as a
schedule up front — and the forgiveness lives in the completion rule
rather than in a script. A rigid plan turns one missed Tuesday into
"behind schedule"; a grid plus a rule turns it into a spare day. That is
the difference between a habit and a deadline, and the whole strategic
bet here is on habits.

Three states the tracker has to handle honestly:

- **Calibrating.** For the first three days a relative-target challenge
  shows no goal at all, because it doesn't have one yet — it is measuring
  the participant's own median while running at the safe floor. A screen
  that showed a number here would be inventing it.
- **A missed day.** Rendered as a spare day or a freeze against the rule,
  never as a failure. Telling someone they blew it on day three is how you
  lose them on day four.
- **Out of reach.** When the rule becomes arithmetically impossible the
  screen says so plainly and offers the next challenge, rather than
  letting someone log into a finish line that no longer exists.

`isComplete()` lives in `src/domain/progress.ts` and is imported by the
operator's funnel. The participant's screen and the number that decides an
archetype's fate cannot disagree, because they are the same function.

### The operator console

Six sections behind a persistent sidebar, because the job is not one
scroll. The nav carries live counts — open decisions, safety holds — so
the thing that needs attention is visible without opening anything.

| Section | What it answers |
|---|---|
| **Overview** | Four KPIs each labelled with the job it does, the funnel as stage-to-stage drop, weekly trends. |
| **Segments** | Activation by tier and by city; repeat and completion by metric and mechanic. |
| **Archetypes** | The full table, worst activation first. |
| **Decisions** | The queue, with actions that change next week's generation. |
| **Safety** | Overexertion holds, the too-easy guardrail, and an overshoot watchlist. |
| **Framework** | Every threshold on the console, defined where it's used. |

The queue **acts**. Retire, keep-anyway, promote, demote and
safety-acknowledge write to `archetype_overrides`, and `generatorWeights()`
reads them: a human decision beats the automatic rule in both directions.
Overrides carry a note, because the interesting ones are exactly those the
data did not justify, and in three weeks nobody remembers why. They also
stay on the board once taken — a decision that vanishes is one nobody can
question later.

Two distinctions the console is careful about, since both are the kind of
thing a dashboard usually flattens:

- **Repeat rate's most recent points are dashed.** They are real data that
  isn't ripe yet, and reading a dip there as a regression is the easiest
  mistake this page could invite.
- **"Over the threshold" is not "unresolved".** An acknowledged archetype
  is still overshooting — the number doesn't move because a human looked
  at it — but generation has resumed, so it stops counting as a hold. A
  console that cries wolf gets ignored exactly when it shouldn't be.

`src/app/ops/_data.ts` wraps the health queries in React's `cache()` so the
shell and the page share one computation per request rather than two.

### The reframe

**The challenge is not the product. The habit is.**

Challenges are the free foundation that builds a daily habit before any paywall
appears. So a challenge with 90% completion and zero repeat joins is a
**failure** — it entertained someone for a week and returned them to baseline. A
challenge with 55% completion and 70% repeat is a **triumph**.

### Four metrics, four different jobs

| Role | Metric | Why |
|---|---|---|
| **North star** | Repeat rate | The only measure of habit formation, which *is* the strategic bet |
| **Kill trigger** | Activation rate | The one failure that condemns the challenge itself |
| **Diagnostics** | Midpoint survival, median % of target, completion (bucketed **both** ways) | Tell you *what to change* |
| **Guardrails** | Too-easy drift, overshoot rate | Catch the system gaming its own objective |

### The single kill condition

> **Retire when activation < 40% at n ≥ 50, holding across ≥2 city tiers and ≥2 weeks.**

Activation failure is the only signal that condemns the challenge itself.
People joined — so the pitch worked — and then could not start. You cannot tune
your way out of that.

| Symptom | Diagnosis | Action |
|---|---|---|
| Low joins | Pitch is wrong | Re-pitch |
| Low completion, healthy activation | Target is wrong | Tune the number |
| Low midpoint survival | Duration is wrong | Shorten it |
| **Low activation** | **Concept is broken** | **Kill** |

The extra clauses matter. **No kill decision on aggregate data alone** — NFA
spans metros and smaller cities, and a challenge can thrive in Bengaluru and
die in Indore. Killing on the aggregate deletes something that works for half
the user base; that's a *targeting* fix, not a kill.

### Activation, defined exactly

```
ACTIVATED := ∃ a qualifying day within 48h of max(join, challenge_start)
             where pct_of_target ≥ 0.50
```

- **50%, not 100%** — activation asks *"could they start?"*, not *"did they succeed?"*.
  Requiring 100% collapses it into completion and destroys its diagnostic value.
- **`max(join, start)`** — someone who joins three days early must not be scored
  as failed-to-start.
- **The qualifying floor is metric-specific**, and this is the part that makes
  the metric mean anything:

> A phone logs steps whether or not you joined. Walking to the bus is ~800
> steps. If a qualifying day were `value > 0`, **every step challenge would
> report ~100% activation and measure nothing at all.**

| Metric | Passive? | Floor |
|---|---|---|
| `steps` | heavily | ≥50% of target **and** ≥1.3× own ambient median |
| `active_minutes` | partly | ≥50% of target, in a ≥10 min bout |
| `workouts_logged` | no | ≥1 |
| `sleep_hours` | **fully automatic** | must land *inside* the 7–9h window — having sleep data is not a behaviour change |

### The unit of analysis is the archetype

You don't kill *"Mumbai Monsoon Stair Streak, week of July 14."* You kill the
**archetype** — `mechanic × metric × difficulty` — after it fails across cities
and weeks. One instance at n=50 is noise.

### Guardrails on the optimiser

The generator is reweighted by these outcomes, so it will cheat if allowed:

- Activation >90% **and** completion >85% → flagged **too easy** and demoted,
  not celebrated. Otherwise the generator learns that trivially easy challenges
  maximise activation: 100% activation, zero habit value.
- >15% of participants exceeding target by ≥2× → **safety review that outranks
  every other state.** In a health product, people massively overshooting is not
  a win.

### The closed loop

Health outcomes feed back into generation (`generatorWeights()`): archetypes
that repeat well are sampled more; archetypes that fail activation are demoted
toward zero and eventually excluded from the pool. The system doesn't just run
without a human — it **improves** without one.

The slate page shows this working: excluded archetypes are listed by name under
"How this slate was built."

### Deliberately not measured

Joins-as-success, DAU, total minutes logged. All three go up when you do the
wrong thing.

---

## Location

The curated ten-city list was a demo convenience. The app now resolves **any
place on earth** into the same `City` shape the generator consumes, via three
keyless sources:

| Path | Source | Precision | Prompt? |
|---|---|---|---|
| Default | `ipwho.is` (server-side) | city-level | none |
| "Use my location" | browser GPS → `nominatim.openstreetmap.org` | precise | opt-in |
| Search | `geocoding-api.open-meteo.com` | any city | none |

**City tier is derived, not hardcoded.** The geocoder returns population, and a
4M threshold reproduces the hand-classification of all ten curated cities
exactly (Kolkata 4.6M → metro, Pune 3.1M → tier-2). That matters because tier is
load-bearing: the kill rule refuses to retire an archetype unless it fails
across two tiers, so an arbitrary city has to land in the right bucket.

An uncurated city has no hand-authored climate zone, so it borrows the nearest
curated city's — used only in the offline fallback, since the live forecast is
fetched from that city's own coordinates either way.

**Privacy:** the IP default is coarse and needs no permission. GPS is opt-in,
rounded to ~1km *before it leaves the browser*, and never persisted — it
round-trips to a city name and is dropped.

## Live topical data

Three public feeds, **none of which need an API key**:

| Signal | Source | Cache |
|---|---|---|
| Weather (7-day forecast) | `api.open-meteo.com` | 3h |
| Air quality (PM2.5 + US AQI) | `air-quality-api.open-meteo.com` | 1h |
| Festival dates | Google's public Indian holiday calendar (ICS) | 30d |

`resolveContext(city, date, signals)` stays a **pure function**; fetching lives
in `signals.ts`. Each feed degrades independently — a failed AQI call still
leaves you the real forecast — and if all three fail the resolver uses hardcoded
seasonal norms and labels itself `climatology` in the UI, so an operator can
always tell a real forecast from a seasonal guess.

Thresholds are the EPA's published AQI bands plus stated product judgments
(`THRESHOLDS` in `context.ts`): US AQI ≥150 blocks outdoor activity, ≥100 blocks
mornings, rain on ≥3 of 7 days makes outdoor plans unreliable, ≥38°C is unsafe
for sustained effort.

**Going live measurably changed the answers.** On 9 Aug 2026, three of ten
cities disagreed with the climatological table:

| City | Live | Hardcoded |
|---|---|---|
| Bengaluru | outdoor OK — 2/7 rain days, AQI 30 | ❌ blocked "monsoon" |
| Chennai | rain 5 of 7 days | ❌ "outdoor OK" |
| Coimbatore | rain 5 of 7 days | ❌ "outdoor OK" |

Delhi came back at **US AQI 211 in August**, a month the hardcoded table treats
as clean-air season. And real festival dates fixed two outright bugs: the
hardcoded window opened post-Diwali on 25 Oct, but **Diwali 2025 fell on 20 Oct**
— missed entirely; and it treated Holi as "after 20 March", while **Holi 2026 is
4 March**.

Disable with `LIVE_SIGNALS=off` to demo the offline path.

## Simulation

`npm run seed` creates 1,400 users across 10 cities with behavioural archetypes
(committed / casual / lapser) and encodes two claims that are meant to be
argued with:

- **Social mechanics have real cold-start friction** — a head-to-head needs a
  rival before you can begin. That friction hits *activation* specifically,
  which is why `head_to_head` archetypes surface as the retire candidates.
- **Competition drives overexertion** — grinders cluster in step-based
  progression ladders, which is what trips the safety guardrail.

---

## Design system

Read off the NoiseFit product surfaces and implemented in
`src/app/globals.css` + `src/components/brand.tsx`. Five things carry the
look, and everything else is in service of them:

1. **A near-black neutral ground** — not blue-black, not grey. Colour in a
   screen arrives as *light falling on it*, never as a painted background.
2. **Headlines in a periwinkle→white gradient** (`.display`), heavy and
   tight. The single most recognisable element of the brand.
3. **Squircle surfaces lit from the top**: a vertical gradient plus a
   brighter hairline on the top edge *only*. That asymmetry is what makes
   a flat dark card read as a physical tile.
4. **Thick round-capped rings** on a dark inset disc, the arc glowing in
   its own colour.
5. **One ambient hue per screen** (`<Glow tone>`), bleeding down from the
   top and gone by the halfway mark — blue for daily, **gold for a
   streak**, violet for authoring, slate for the console.

Colour is reserved for meaning: gold for a streak, green for a day that
counted, red for a kill line. Non-semantic icons are monochrome silver
SVG (`GlyphRun`, `GlyphChart`) — colour emoji were the obvious shortcut
and the wrong one, since they drag in a second unrelated palette.

The tracker's day grid is the streak calendar: weeks of seven, a flame on
dark ground for a day that counted in a streak challenge, a filled tick
for one in a consistency challenge, a hollow ring for a miss, and a bar
under each week showing how much of it landed.

**The participant app renders inside a handset above 900px**
(`src/components/PhoneFrame.tsx`): bezel, status bar, side rails, and —
the part that matters — its own scroll container with the tab bar pinned
to the screen rather than the viewport. A 400px column floating in a
1440px browser reads as a broken website; the same column in a device
reads as an app. Below 900px the frame is completely inert: no wrapper,
no bezel, no fake status bar under the real one, and the document scrolls
normally. The markup is unconditional and a media query does all the work,
so there is no breakpoint flash on first paint.

## Two things the participant tracker exposed

Building the day-by-day view meant asking questions of the engine that the
operator dashboard alone never had to ask, and two answers were wrong.

**The weekly ramp was never applied.** `weeklyRampPct` was written onto
every progression skeleton (`skeleton.ts`) and bounded by the validator —
and read by nothing. The one mechanic whose entire premise is "a little
more each week" was flat in practice, and the simulated outcomes behind
the dashboard had been scoring a ramp that never happened. There is now a
`targetForDay()` that compounds it weekly and hard-caps the total at the
same +20% over baseline everything else obeys.

**The qualifying floor was inverted.** A day counted only if it cleared
1.3× the participant's ambient median. But the target is *itself* derived
from that median — a moderate step challenge asks for baseline +15% — so
the floor sat at **113% of the target**. Hitting your goal exactly was
scored as not having made a real attempt. Activation, defined in the
framework as a 50% bar, was silently a 113% bar, and completion could
barely be reached at all.

The floor is now measured up from a normal day rather than up from zero:

```
floor = ambient + 0.5 × (target − ambient)
```

Half the distance the challenge is asking you to travel. Always above
passive accrual, so walking to the bus never counts; always below the
target, so hitting your goal always does. Where there is no increment to
halve — an absolute target, or the safe floor during calibration — the
flat multiple is still correct and still applies.

A related gap: the 48h activation window sits *inside* the 3-day baseline
window, so "no baseline yet" used to mean "no floor at all", and every
step challenge reported ~100% activation — precisely the failure the floor
exists to prevent. A population prior (`populationAmbient`) now stands in
until the participant's own median is known.

## Known limitations

- **Live signals only cover the forecast horizon** (±14 days). Beyond that the
  resolver falls back to seasonal norms and labels itself `climatology`. A
  historical backfill would need Open-Meteo's archive API.
- **Exam season is still a heuristic** (Feb – mid-Mar). No public API exposes
  Indian board-exam calendars.
- **Thresholds are provisional.** 40% activation, the 0.35–0.70 completion band
  and the health weights are calibrated to be *defensible and tunable*, not
  tuned — they want real distributions. They are named constants in
  `src/health/framework.ts`, not magic numbers.
- **Repeat rate is measured over a 7-day window** after a challenge ends, which
  is short. With real data I'd fit this properly.
- **The clock is simulated.** A challenge runs in integer days from a
  world clock the operator advances (`/ops`), so a 14-day challenge can be
  watched end to end without waiting a fortnight. Real time would be a
  scheduler, not a design change.
- **A participant is stored against one of ten curated cities.** Search
  reaches anywhere on earth and then snaps to the nearest — the health
  engine needs a per-tier split to apply the kill rule, and a population
  of one-person cohorts has no tiers.
- **Logging is self-reported.** A real build reads steps and sleep from
  HealthKit or Google Fit; the qualifying floor already assumes passive
  device data, so this is an integration, not a redesign. Manual entry is
  capped at an implausibility limit so one fat-fingered figure can't
  poison an archetype's overshoot guardrail.
- **Completion sits low across the board** (0–20%) in the seeded data
  against a 35–70% healthy band, so most archetypes read "tune: lower the
  target". That is the framework working — median effort is 86–95%, so
  people genuinely are trying and just missing — but the simulator's
  adherence curve was calibrated against the old, broken floor and has not
  been re-tuned. I deliberately left it: fitting the simulation to produce
  a prettier dashboard is exactly the wrong direction of causation.
- **`gemini-flash-latest` has a ~20 request/day free tier.** Default is
  `gemini-flash-lite-latest` (~1,000/day); override with `GEMINI_MODEL`.

---

## Layout

```
src/domain/     types · policy (the gate, + the day-wise target) · progress
                (participant view + isComplete) · context · mechanics ·
                skeleton · authoring
src/composer/   ChallengeComposer interface · deterministic · gemini
src/health/     framework (the definitions) · activation (the qualifying
                floor) · compute (funnel, trends, segments, the loop)
src/db/         sqlite schema · repo · participant (real joins and logs)
src/app/        / (the door) · (app)/ participant · /ops operator · /api
scripts/        seed (simulator) + four check scripts
```
