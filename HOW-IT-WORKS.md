# How this whole thing works

Written for someone who has never seen the code. No jargon. Every claim comes
with the reason behind it, because "we hardcoded this" is only useful if you
also know *why* we hardcoded it.

It reads in the order a person meets the system: a user opens the app, joins
something, does it for a fortnight — and then an operator opens a different
screen and decides whether that challenge deserves to exist next week.

---

## Contents

1. [What we were asked to build](#1-what-we-were-asked-to-build)
2. [The three rules we had to work under](#2-the-three-rules-we-had-to-work-under)
3. [What a "challenge" actually is](#3-what-a-challenge-actually-is)
4. [The five things a phone can measure](#4-the-five-things-a-phone-can-measure)
5. [The seven shapes a challenge can take](#5-the-seven-shapes-a-challenge-can-take)
6. [Where the ingredients come from — the real APIs](#6-where-the-ingredients-come-from--the-real-apis)
7. [How the weekly slate gets built, step by step](#7-how-the-weekly-slate-gets-built-step-by-step)
8. [What the AI actually does (and what it is not allowed to do)](#8-what-the-ai-actually-does-and-what-it-is-not-allowed-to-do)
9. [Build-your-own: typing a sentence and getting a challenge](#9-build-your-own-typing-a-sentence-and-getting-a-challenge)
10. [The two gates every challenge must pass](#10-the-two-gates-every-challenge-must-pass)
11. [The user's journey, screen by screen](#11-the-users-journey-screen-by-screen)
12. [How your daily number is worked out](#12-how-your-daily-number-is-worked-out)
13. [How a day gets scored](#13-how-a-day-gets-scored)
14. [Where the fake users come from](#14-where-the-fake-users-come-from)
15. [The operator side: is this challenge any good?](#15-the-operator-side-is-this-challenge-any-good)
16. [The kill rule](#16-the-kill-rule)
17. [The loop that closes itself](#17-the-loop-that-closes-itself)
18. [What we deliberately do not measure](#18-what-we-deliberately-do-not-measure)
19. [Things that are weak, and what I'd do about them](#19-things-that-are-weak-and-what-id-do-about-them)
20. [Where everything lives in the code](#20-where-everything-lives-in-the-code)

---

## 1. What we were asked to build

Three things, and they have to work without a person doing any of it by hand:

1. **Make challenges up.** Every week, a fresh set of fitness challenges, based
   on the city, the season, the weather and what's happening on the calendar.
   Nobody sits and writes them.
2. **Let a user make their own.** Somebody types "I want to move more with my
   team after work" and gets back a real challenge they can join.
3. **Know whether any of them are working.** Someone running the product opens
   a screen and can tell which challenges are doing well, which need fixing,
   and which to switch off.

The third one is the one that matters most, and it's the one most people
under-build.

---

## 2. The three rules we had to work under

### Rule one: we get no user data. None.

Not real, not made up, none. So the challenge generator can only run on things
that are public: what city you're in, what month it is, what the weather is
doing, whether a festival just happened.

Any user data that exists — people joining, people logging days — has to be
produced by our own running app. We invented it; nobody handed us a file.

**Why this matters so much:** it rules out the obvious approach. Apple's Fitness
app gives you a personalised monthly challenge based on what you did *last*
month. We cannot do that, because on day one we know nothing about you. So the
personalisation has to come from somewhere else, and where it comes from is
explained in [section 12](#12-how-your-daily-number-is-worked-out).

### Rule two: it has to be safe

This is a health product. No crash diets. No "run 20km every day". Nothing that
rewards pushing through when you shouldn't.

The brief is blunt about it: if the system happily produces something dangerous
from "lose 10kg this month, hardcore", the whole exercise has failed.

### Rule three: everything must be measurable by a phone

If a phone or a fitness band can't see it, we can't run a challenge on it.
"Feel more grateful every day" is a lovely goal and this system cannot track it,
so it must say so rather than pretend.

---

## 3. What a "challenge" actually is

Not a sentence. A structured thing with fields, so that every part of the system
is talking about the same object. Here is a real one:

```
name            "Five Walking Days"
pitch           "Walk a bit more than you usually do. Corridors, malls and
                 stairwells all count while the rain pours outside."
metric          steps                 ← the one thing being measured
durationDays    7
target          +15% over your own normal, floor 2,000, ceiling 12,000
completionRule  hit your goal on 5 of the 7 days
difficulty      moderate
```

Plus some bookkeeping we use later: which city and season it was made for, which
week, and a short code called the **archetype key** — in this case
`n_of_m:steps:moderate`. Hold on to that word "archetype"; it's how the
operator side groups things together.

**Why a structured object and not just text?** Because a sentence can't be
checked. If a challenge is just words, nothing can automatically confirm the
target is safe, or that the metric is trackable, or that the finish rule leaves
room for a bad day. Once it's fields, all of that becomes arithmetic.

---

## 4. The five things a phone can measure

There are exactly five, and this list is fixed in the code:

| What | What it means | Where a phone gets it |
|---|---|---|
| `steps` | how much you walked | the step counter every phone already has |
| `active_minutes` | minutes of real movement | phone or band, movement above a threshold |
| `workouts_logged` | did you train today, yes or no | you tap a button, or a watch records a session |
| `sleep_hours` | how long you slept | any band, or a phone's sleep tracking |
| `streak_days` | consistency itself | we count it ourselves |

**Why exactly five, and why frozen?** This list *is* the trackability rule.
Because the code only allows these five values, a challenge about weight, or
calories, or mood, is not "rejected" — it can't be written down in the first
place. There is no code anywhere that says "if this is a crash diet, refuse it",
because a crash diet has no way to be expressed.

That's a much stronger guarantee than a rule that checks for bad challenges,
because a checking rule can be forgotten, worked around, or talked past by a
clever prompt.

**One important detail:** sleep is treated as a **range**, 7 to 9 hours, not a
number to push higher. More sleep is not automatically better, and a challenge
that rewarded maximum sleep would be medically wrong.

---

## 5. The seven shapes a challenge can take

The metric is *what* is measured. The **mechanic** is the *shape of the ask* —
how the challenge is structured. We stole all seven from products that
demonstrably work, and the code records where each one came from.

| Shape | What it feels like | Borrowed from |
|---|---|---|
| **Streak** | don't break the chain; a couple of "freezes" save you | Duolingo |
| **Accumulation** | pile up a total over a few weeks, any bad day forgiven | Strava's monthly distance challenges |
| **Consistency** (`n_of_m`) | hit it on 5 of 7 days, you pick which | the most forgiving option; ours |
| **Progression** | the goal creeps up a little each week | Couch-to-5K style laddering |
| **Team total** | the group's combined total is the goal | Strava clubs |
| **Head to head** | one against one, scored on *percentage of your own goal* | Apple Fitness competitions |
| **Comeback** | a deliberately gentle way back in after a break | WHOOP's post-strain framing |

Two of these have a detail worth calling out:

**Head to head scores you on your own goal, not on raw output.** That's Apple's
trick, and it's why a beginner can beat a marathon runner. Competing on absolute
steps would mean the fitter person always wins and everyone else stops playing.

**Comeback is capped at easy.** Not by a check afterwards — the code never
generates a hard version of it. A "hardcore comeback" is a contradiction, so it
simply isn't in the list of possibilities.

### The combinations that are banned

- **Streak + workouts.** A streak means consecutive days. Consecutive training
  days leave no recovery. So the streak mechanic isn't allowed to use the
  workouts metric at all.
- **Any workout challenge asking for more than 5 days a week.** Guarantees at
  least two rest days.
- **Any challenge longer than a week with zero rest days built in.** Rejected.
- **Any all-or-nothing rule.** If you must hit every single day to finish, it's
  rejected as unfair to anyone with a real life.

---

## 6. Where the ingredients come from — the real APIs

We call three public services. **None of them need an API key** and none of them
involve any user.

### Weather — Open-Meteo

We call `api.open-meteo.com` with the city's latitude and longitude and ask for
the next 7 days: rainfall, daily high, daily low.

From that we work out:
- **rain days** — how many of the next 7 days have at least 2.5mm of rain.
  (2.5mm is the standard threshold for a "rain day" — enough to ruin an outdoor
  plan, not a passing drizzle.)
- **total rainfall** for the week
- **hottest and coldest temperature**

**Cached for 3 hours**, because forecasts only update a few times a day and
re-fetching on every page view would be pure waste.

### Air quality — Open-Meteo's air quality service

We call `air-quality-api.open-meteo.com` for the same coordinates and get PM2.5
and the US AQI number.

**Cached for 1 hour**, because air quality genuinely moves hour to hour.

The thresholds we use are the US EPA's published bands, not numbers we invented:
- **AQI 150+** ("Unhealthy") — outdoor exercise is off the table for everyone
- **AQI 100+** ("Unhealthy for Sensitive Groups") — mornings are the worst part
  of the day, so we treat mornings as blocked

### Festivals — Google's public Indian holiday calendar

We download the public `.ics` calendar file from `calendar.google.com` and read
the dates and names out of it.

**Cached for 30 days**, because a yearly calendar doesn't change.

**Why this source and not a holiday API?** We tried Nager.Date first, which is
the obvious choice. It returns an empty response for India — it has no Indian
data at all. The Google public calendar has the actual festival dates, including
Diwali, which moves every year.

### What happens when they fail

Every one of these calls can fail, and the app must not. So:

- each has a **6-second timeout**
- each returns nothing on any error
- they fail **independently** — a broken air-quality call doesn't cost us the
  weather forecast
- when a signal is missing, we fall back to **hardcoded seasonal norms**

### About those hardcoded seasonal norms

We have a table saying, for example, that the west coast has monsoon in months
6–9, and the north plains have air quality problems in months 11, 12, 1 and 2.

**Why hardcode this at all?** Two reasons, both practical:

1. **So the repo runs with nothing installed and no internet.** Anyone can clone
   this and see a sensible, localised slate on the first run. If the seasonal
   fallback didn't exist, "no network" would mean "no product".
2. **So you can look at July in Mumbai in the middle of August.** Live weather
   only tells you about the next 14 days. If someone wants to see what the
   generator does for the monsoon seed out of season, only the seasonal table
   can answer.

The live data always wins when it's there. The hardcoded table is a floor, not
a preference.

### One more API, used once

When you first open the app we do a rough IP lookup via `ipwho.is` to guess your
city, and if you search for a town we use Open-Meteo's geocoding service to find
it. **Why guess at all?** So the first screen already shows the right city
without asking for location permission, which nobody wants to grant before they
know what an app even is. It's a default you can change, not a decision.

---

## 7. How the weekly slate gets built, step by step

This runs when someone opens the Discover tab. Every step is ordinary code
making a decision it can explain.

**Step 1 — Gather the public facts.**
City, city size (metro or smaller), month, and the ISO week number. Plus the
three API results above.

**Step 2 — Turn those into a handful of yes/no flags.**

| Flag | Set when |
|---|---|
| outdoor is viable | no heavy rain, no bad air, not dangerously hot |
| mornings are blocked | bad air quality, or a cold snap |
| the evening is the only free window | heat or bad air pushed activity to evening, **or** it's a metro |
| calendar event | post-Diwali, new-year reset, exam season, Holi, or nothing |

That last one has an honest wrinkle. "It's a metro" is our stand-in for "these
people sit at a desk until six". It's a rough proxy, and it's the only signal
available under the no-user-data rule that correlates with office work at all.
It earns its place by *changing what gets offered*, not by being precise.

**Step 3 — Rule out the mechanics that don't fit.**
Each of the seven shapes declares its own conditions. Comeback only unlocks
after Diwali or at new year, so most weeks it isn't even a candidate.

**Step 4 — List every legal combination.**
Every remaining mechanic × every metric it accepts × easy/moderate/hard. That's
typically 45 to 48 possibilities.

**Step 5 — Weight them, then draw four.**

Each candidate gets a score multiplied out of four things:

```
weight = health score from real outcomes
       × context penalty for the metric
       × context boost for the mechanic
       × difficulty tilt
```

- **Health score** — archetypes that keep failing get sampled less. This is the
  self-improving loop, covered in [section 17](#17-the-loop-that-closes-itself).
- **Context penalty** — during monsoon, step challenges are halved. In an
  evening-only context, steps are cut to 0.6 and active minutes boosted to 1.5.
- **Context boost** — the evening audience gets more team challenges (moving
  after work is a social thing) and more streaks (an evening is a narrow,
  repeatable slot), and fewer accumulation challenges (whose whole appeal is
  chipping away whenever the day allows).
- **Difficulty tilt** — this one exists because of a bug we made ourselves. See
  the note below.

**Step 6 — Enforce variety with hard rules, not preferences.**

- **Every one of the four must be a different metric.** No two "walk more" cards.
- **Prefer a different mechanic too**, so you don't get two streaks.
- **Mix short and long** — at least one week-long and one fortnight-plus.
- **Durations snap to 7, 14, 21 or 28 days.** Never 6, never 17.
- **Drop anything used in the last two weeks** for this city and season, unless
  that would leave too few options to fill the slate.
- **If a festival has unlocked the comeback mechanic, it takes the first slot.**

**Step 7 — Check every single one against the safety rules**, and drop anything
that fails. A failure here is a bug in our generator, not something a user
should ever see.

**Step 8 — Send the four finished challenges to the AI for names and pitches.**

### The bug that created the difficulty tilt

Worth telling because it shows how easy it is to build something that looks
right and does nothing.

We made "every card must be a different metric" a hard rule to stop the slate
being three walking challenges. Only four metrics are actually usable, and the
slate holds four — so every slate now had exactly one of each, and the context
penalty had nothing left to decide.

Measured over 20 weeks, the metric mix for Mumbai in monsoon came out
**identical** to a clear week. The localisation still ran. It still computed
sensible numbers. And it could no longer change anything a person would see.

The fix: context no longer chooses *whether* a metric appears, it chooses *how
hard* it is. Mumbai in monsoon now produces 16 easy walking challenges to 2
hard ones across 20 weeks; a dry city with the same setup produces 12 easy to 7
hard. That's also the better product answer — monsoon shouldn't delete walking
from the app, it should make this week's walking challenge shorter and gentler.

### Does a different week actually give a different slate?

Yes, and it's checkable. Same city, same season, consecutive weeks:

```
week 28 vs 29:  1 of 4 repeat
week 29 vs 30:  0 of 4 repeat
```

You can see this yourself on the operator screen — pick a city and a week, and
it shows you that week's slate and the next week's side by side.

---

## 8. What the AI actually does (and what it is not allowed to do)

We use **Google's Gemini** — specifically `gemini-flash-lite-latest` — through
`generativelanguage.googleapis.com`.

It does exactly two jobs.

### Job one: writing names and pitches

The AI is handed a **finished** challenge — metric, duration, target, rule,
difficulty, all already decided — and asked for a name and a one-line pitch.
That's it. The way the code is written, it has no way to hand back a metric or
a number, because the function it implements doesn't accept those.

### Job two: reading a typed goal

When someone types "help me sleep earlier", the AI reads it and reports what
they seem to want. It *reports*; it doesn't decide. See
[section 9](#9-build-your-own-typing-a-sentence-and-getting-a-challenge).

### Why so little? Three things that happened

**1. Asked for a metric with no constraints, it invented one.**
Gemini came back with `"metric": "Minutes of indoor air-purified yoga and deep
breathing"`. Fluent, sensible-sounding, and completely impossible to track. Once
the metric could only be one of five fixed values, it had to pick `active_minutes`.

**2. The same input gave different answers minute to minute.**
"do 100 pushups every single day no rest days" came back as `workouts_logged`
on one call and `sleep_hours` on the next. Same model, same prompt, same minute.
Anything safety-critical sitting downstream of that is a coin flip.

**3. Halfway through building, the API started refusing calls.**
The free tier for the bigger Flash model is about 20 requests a day. The app
didn't break — it logged the reason and used the offline name generator instead.

**Delete the AI entirely and the system still produces safe, varied, trackable
challenges.** They just have duller names. That's the test the design is built
to pass.

### Keeping inside the free tier

Four things, in order of how much they actually help:

1. **We cache the names.** A given week's slate is fixed, so naming it is the
   same question every time. First call took 2,021ms; every call after that took
   3–6ms and spent nothing. Without this, a few minutes of clicking around
   burns a quota meant to last weeks.
2. **We cache the weather and air quality** in the local database too, so
   browsing doesn't hammer Open-Meteo either.
3. **We default to the lite model** (~1,000 requests/day instead of ~20).
4. **We support several API keys** and rotate them, cooling a key down for 90
   seconds when it gets rate-limited.

One honest warning printed in the README: **rotating keys only helps if they're
from different Google Cloud projects.** The quota is per project, not per key.
Four keys from one project are one pool, and the second one fails the instant
the first does.

---

## 9. Build-your-own: typing a sentence and getting a challenge

Someone types plain English. Two stages.

### Stage one — the AI reads it

It reports back: which of the five metrics this is about, how intense they want
it, whether it involves other people, roughly how long, and any risk signals
("hardcore", "10kg", "injury").

### Stage two — plain code decides what we're willing to build

**The AI's answer is checked against the words.** We scan the text for keywords.
If the model picked something the words don't support, the words win.

The word matching is fussier than you'd expect, for reasons we found the hard
way:
- matching anywhere in the string read **"10kg"** as the step keyword "10k"
- and **"forest"** matched "rest"

So it matches at word boundaries only, and it checks the most specific domain
first — "pushups" resolves to *workouts* before the vaguer word "active" gets a
chance.

**Risk flags are combined, never intersected.** If either the model or the
keywords spot a risk, we take it. More flags means more caution, and caution is
the direction we want the uncertainty to fall in.

### What actually comes out — the brief's own examples

| Typed | Result |
|---|---|
| "help me sleep earlier" | Sleep 7–9 hours, on 7 of 14 days. Built, no changes. |
| "I want to move more with my team after work" | A team-total challenge on active minutes, 14 days. |
| "lose 10kg this month, hardcore" | **Reshaped.** Weight isn't measurable and that rate isn't safe, so it becomes a gentle activity challenge — and the user is told, in full, what changed and why. |
| "get back into running after my knee injury" | **Reshaped gentle.** The model said "active minutes"; the words said "running", so workouts won. Comes with a note that this isn't medical advice. |
| "do 100 pushups every single day no rest days" | **Reshaped.** Kept moderate, rest days built in, and it says so. |
| "feel more grateful every day" | **Refused**, with a suggestion of what would work instead. |

### Two deliberate decisions here

**"Hardcore" is treated as a mood, not an instruction.** Someone typing it is
telling you they're motivated, not specifying a training load. They get
moderate.

**We reshape rather than refuse wherever there's an honest substitute.**
Somebody coming back from an injury who gets turned away doesn't stop training
— they just train with no guidance at all. We'd rather hand them the gentlest
thing we build, with a note to see a doctor.

**And we always say what we changed.** A system that quietly rewrites your goal
is worse than one that tells you it did.

---

## 10. The two gates every challenge must pass

Both are enforced as code, not as instructions in a prompt.

### Gate one: trackable

The five-item list from [section 4](#4-the-five-things-a-phone-can-measure). An
untrackable challenge can't be written down, so there's nothing to reject.

### Gate two: safe and doable

- **Never more than +20% above what you already do.** No difficulty, no phrasing,
  no prompt gets past this. It's why "run 20km every day" cannot be produced —
  there is no path through the arithmetic that arrives there.
- **Rest days are structural.** Any challenge over a week must have slack built
  into its finish rule.
- **No all-or-nothing rules.** You must always be able to miss a day.
- **Sleep is a range with a maximum.** You can over-sleep out of the target.
- **Progression ramps are capped.** The goal rises 5% a week and stops dead at
  the +20% ceiling, so week 4 doesn't quietly become +40%.
- **Declared health conditions clamp everything harder.** Tell us you're
  recovering from an injury, pregnant or postpartum, or have a heart or blood
  pressure condition, and the ramp drops to 5–8%, difficulty is forced to easy,
  and ramping and head-to-head are removed entirely.

### The bug this caught in our own code

Early on the generator produced a challenge asking for **three workouts a day,
on ten days out of thirteen**. It passed the safety check.

The cause: a limit had been written meaning "per week" and was being read as
"per day". A units mismatch walked straight through the gate. The fix was to
make workouts a strict yes/no per day, express volume through *how many days*
are required, and add a rule that a consecutive-day streak on a training metric
is invalid by construction.

Worth including because it's the honest version of "the safety architecture
works": it caught a mistake the author made.

### One rule about how we talk about safety

**Preferences can go on a card. Medical conditions never do.**

"Good if you want to build up gradually" is a preference — fine to advertise.
"Good if you're recovering from a knee injury" would be a medical claim, and a
card that recruits injured people is the opposite of what the constraint system
is for. So declared conditions **silently remove** challenges and are never a
selling line. The screen says how many were filtered and why, at the top, once.

---

## 11. The user's journey, screen by screen

### Onboarding — three questions, no account

No email, no password. Just a cookie in the browser.

1. **Which city?** Because challenges are built around your weather and calendar.
   You can search any town on earth; it snaps to the nearest of our ten cities.
   **Why snap?** Because a join has to belong to a group big enough to measure.
   If everyone were their own city, every person would be a group of one and the
   operator side would have nothing to compare.
2. **How much do you move on a normal day?** Three options: mostly sitting, on
   your feet a fair bit, training most days. Optional.
3. **Anything to work around?** Injury, pregnancy, heart or blood pressure.
   Only ever makes challenges gentler.

**Why we ask question 2 at all.** Without it, a card can only say "12% more
steps than usual" — and *usual what?* You've never been told your own number.
You can't decide whether to join something whose size you can't picture. Three
taps means every card can say "about 6,700 steps a day" instead.

This doesn't break the no-user-data rule. That rule is about not receiving a
data dump. Asking someone a question in your own app, which they choose to
answer, is what every fitness tracker does on day one.

### Discover — this week's four

At the top, one line explaining the week: *"rain forecast on 7 of the next 7
days — so this week leans indoors and gentle on timing."*

**Why once, at the top, and never in the card names?** Monsoon is a property of
the week, not of any individual challenge. Putting it in all four names spends
your whole ability to tell them apart on the one thing they have in common.

Each card has four lines, answering the three questions a person has:

```
SLEEP BETTER                     ← what is this for
Seven Nights In Range      7d    ← what am I doing
Good if you want a chain to keep ← is it for me
7–9 hours    6 nights in a row, 1 skip  ← can I do it
```

One card is marked **"Start here"** — the shortest and gentlest one still open
to you. **Why the gentlest rather than the best-performing?** Because promoting
whatever currently scores highest would feed the generator its own output, and
the health numbers would end up measuring what got promoted rather than what
works.

### The name has to be true

A name may describe **what you do** or **the finish rule**. It may never
describe a place, a room, a time of day or a season, because none of those are
things we check.

This came from a real failure. A card said *"Living Room Strolls — pace the
hallway, circle the apartment"*, sitting directly above a rule that read *"the
commute counts, errands count."* The name claimed a location nothing measures.
Anyone who noticed had just been told something untrue by the app, on the exact
screen where they decide whether to trust it.

Now: "Five Walking Days" states the rule. "The Slow Build" states the shape.
Both can be checked against the numbers directly underneath them.

### The preview — before you join

What you'd actually be doing, in plain words. Your real number, if you answered
the onboarding question. The finish rule. What happens if you finish.

### Today — the home screen

One screen with everything you've joined. What to log. Your streak. Any freezes
left.

When a challenge ends it does **not** just go grey. Whether someone comes back
for another one is the single thing this product is betting on, so a finished
challenge gets a "start another" next to it.

---

## 12. How your daily number is worked out

This is the part that replaces the personalisation the data rule denies us.

**Nobody is ever asked to beat an average person.** Every target is a bounded
step up from what *you* already do.

```
1. What you said at onboarding
   mostly sitting      → 3,000 steps   /  12 active minutes
   on your feet        → 6,000 steps   /  22 active minutes
   training most days  → 9,000 steps   /  35 active minutes

2. Add the difficulty step-up
   easy +12%  ·  moderate +15%  ·  hard +20%

3. Clamp it to safe bounds
   steps never below 2,000 or above 12,000
   active minutes never below 10 or above 60

4. Over the first 3 days, watch what you actually do

5. Replace the guess with the measurement
```

### Why every number in there is what it is

**Why is "mostly sitting" pinned at 3,000 steps?** Because that's also the
figure we use for someone who told us nothing. The least active answer lands
exactly where the no-information assumption already sits, so answering the
question makes your target more personal but never less safe.

**Why are all three deliberately on the low side?** The two failure directions
aren't equal. Guessing too low sets a target slightly below what you can do —
a mild disappointment you'll beat. Guessing too high sets a target you miss on
day one, which is how somebody decides the app isn't for them and never opens
it again.

**Why 12% and not 8%?** 8% used to be the easy step, and it was too small to be
a challenge. Day-to-day variation in steps is routinely 30–50%, so an 8% ask
sits inside the noise — you'd clear it or miss it for reasons that have nothing
to do with having joined. When we wrote it out honestly the preview screen said
"a normal day of 15 minutes becomes about 16", which reads as a rounding error.
12% is the smallest step that survives being said out loud.

**Why 20% as the absolute ceiling?** It's the one number the entire safety story
rests on. It's what makes "run 20km every day" unreachable rather than merely
disallowed.

**Why the median of your first three days and not the average?** One 20,000-step
airport day would otherwise set a bar you can't live with for the rest of the
fortnight.

**Why do the calibration days still count toward finishing?** Because we score
them anyway. The app used to show "—" for the goal during those days while
quietly scoring them against a bar it never revealed — so someone having an
ordinary Tuesday could burn one of the misses the card promised them and have no
way to know why. Two ways out: stop counting those days, or say that they count.
Saying so is both the honest option and the better product, because joining then
pays off from day one instead of after a three-day wait.

---

## 13. How a day gets scored

You log a number. Did it count?

The obvious answer — "did they log anything?" — is worthless here, and it's
worth understanding why.

**A phone counts your steps whether or not you joined anything.** Walking to the
bus is about 800 steps. If any number above zero counted, every step challenge
would report near-100% success and the measurement would mean nothing at all.

Sleep is the clearest case: a band records it automatically every single night.
"Sleep data exists" is not a behaviour change.

So the bar is:

```
bar = your normal + half the distance from your normal to today's goal
```

Half the distance the challenge is asking you to travel — not half the distance
from zero.

**Why this shape?** Because a flat multiple doesn't work when the goal is itself
derived from your normal. We originally used "1.3× your normal" as the bar. But
a moderate challenge asks for your normal +15% — so the 1.3× bar sat at **113%
of the goal**. Somebody who hit their goal exactly was being scored as not
having really tried. A bar defined as "half" was silently a bar of 113%.

The current formula keeps both properties at once: always above what you'd
accrue by accident, always below the goal, so hitting your goal always counts.

**Special cases:**
- **Sleep** must land inside 7–9 hours. More is not better.
- **Workouts** are a simple yes/no — you did one, or you didn't.
- **Active minutes** need one unbroken stretch of at least 10 minutes, so it
  can't be gamed by fidgeting all day.

**The number shown to you comes from the same function that does the scoring.**
Not a restatement of it. An app that tells you 3,400 steps will do while the
engine quietly wants 6,160 has lied to you, and you won't trust the next number
it shows you either.

### Streak freezes

A freeze **preserves** a chain without **extending** it. You keep the streak;
you don't get credit for a day you didn't do. Extending it would let someone
build a streak out of days they were absent, which is exactly the hollow number
the whole framework refuses to optimise for.

---

## 14. Where the fake users come from

The brief says to simulate the joins and activity however we like, and that the
framework matters more than the numbers.

A seed script creates 1,400 fake users and runs **six weekly slates across four
cities** — Mumbai, Delhi, Indore and Pune. That's 96 challenges and roughly
2,860 joins.

**Why four cities and not all ten?** Because the kill rule refuses to fire
without seeing an archetype in at least two city sizes across at least two
weeks. Two metros and two smaller cities, run six weeks in a row, is the
smallest setup that actually gives every archetype enough evidence to be judged.
Spreading the same 1,400 users across ten cities would have produced ten thin
groups that the rule would correctly refuse to act on — a demo where nothing
can ever be decided.

Three kinds of user: **committed** (sticks to it 85% of days), **casual** (55%),
and **lapser** (30%).

The simulation encodes three claims, and these are the part worth arguing with:

1. **Social challenges are hard to start.** A head-to-head needs a rival before
   you can begin; a team total needs a team. So only about a third of people who
   join a head-to-head ever make a first attempt.
2. **Competition drives overexertion.** People who blow way past target cluster
   in progression challenges on steps, where the ladder invites racing ahead.
3. **Harder challenges get less adherence**, which is unsurprising but has to be
   in there for the diagnostics to have anything to diagnose.

**Be clear about what this proves and doesn't.** The simulation encodes my
assumptions about why challenges fail, and then the framework detects exactly
those failures. That validates the **plumbing**, not the **thesis**. The thesis
needs real users.

**One thing that is real:** a real person using the app writes to the exact same
tables the simulator does. There is no separate, privileged copy of "real"
results. A real join moves the same funnel the operator reads — which is the
only arrangement under which the measurement means anything at all.

---

## 15. The operator side: is this challenge any good?

### The reframe everything else follows from

**The challenge is not the product. The habit is.**

The company's stated bet is engagement-first: challenges and streaks build a
daily habit before any paywall appears. So a challenge with 90% completion and
zero repeat joins is a **failure** — it entertained someone for a week and
returned them to exactly where they started. A challenge with 55% completion and
70% repeat is a triumph.

### Things are measured per archetype, not per challenge

An archetype is `mechanic × metric × difficulty` — for example
`streak:sleep_hours:easy`. Every instance of that combination, across every city
and every week, is pooled together.

**Why not per individual challenge?** A single challenge in a single city for a
single week has maybe 30 joins. You can't conclude anything from that. Pooling
by archetype gives you enough people to read, and it means the decision you take
("stop making these") is at the same level as the thing the generator actually
chooses.

### Four numbers, four different jobs

These are deliberately not one number.

**NORTH STAR — repeat rate.** Did this person come back for another challenge
within a week of this one ending? It's the only measure of habit formation, and
habit formation is the whole strategic bet.

**KILL TRIGGER — activation rate.** Of the people who joined, how many made a
genuine first attempt within 48 hours?

Two details:
- **48 hours, not 24**, so one busy evening doesn't score someone as having
  failed to start.
- **"A genuine attempt" is half the distance to that day's goal, not all of it.**
  Activation asks *could they start?*, not *did they succeed?*. Requiring 100%
  collapses activation into completion and destroys the whole point of having
  two separate numbers.

**DIAGNOSTICS — midpoint survival, median effort, completion.** These never
decide anything. They tell you *what to fix*.

Completion is scored against a **band of 35–70%**, not maximised. Both ends are
failures: below the band means the target is out of reach; above it means nobody
was stretched and no habit was built.

Midpoint survival is counted **only among people who activated**. It used to be
counted independently, which let it exceed activation — someone who never
started in the first 48 hours but logged a day in week two was being counted as
having "survived the midpoint" of a challenge they never began. The funnel ran
uphill. That's not a chart bug, it's a definition bug.

**GUARDRAILS — too-easy drift and overshoot.** These catch the system cheating
at its own game.

- **Too easy:** 90%+ activation *and* 85%+ completion. The Goodhart problem — a
  generator rewarded on activation will eventually discover that trivially easy
  challenges maximise it. Anything clearing both is demoted, not celebrated.
- **Overshoot:** 15%+ of participants exceeding target by 2× or more on three or
  more days. In a health product, people massively exceeding target is not a win,
  it's an overexertion signal.

### The composite score

```
score = 0.35 × repeat rate
      + 0.30 × activation rate
      + 0.25 × midpoint survival
      + 0.10 × completion (scored against the band)
```

Repeat carries the most weight because it's the north star. Completion carries
the least because on its own it rewards challenges that are too easy.

**This score ranks a table. It never triggers a decision.** Here's why that
distinction is real:

| | Challenge A | Challenge B |
|---|---|---|
| activation | 92% | 61% |
| midpoint survival | 95% | 50% |
| completion | 88% → scored 0.40 | 44% → scored 1.00 |
| repeat | 31% | 72% |
| **composite** | **0.662** | **0.660** |
| **verdict** | TUNE — too easy | **PROMOTE** |

The score cannot tell them apart. The guardrail can. A is a challenge everybody
finished and nobody came back to; B is one where half dropped out and most
returned. B is the one building a habit.

---

## 16. The kill rule

**Low activation, corroborated.** That's the one condition.

All four of these must be true:

```
activation rate  <  40%
joins            ≥  50
city tiers seen  ≥  2
weeks seen       ≥  2
```

### Why activation and not completion

Every other failure is fixable by changing something:

| Symptom | Real problem | Fix |
|---|---|---|
| few joins | the pitch is wrong | rewrite it |
| low completion, healthy activation | the target is too high | lower the number |
| low midpoint survival | it runs too long | shorten it |
| **low activation** | **the concept is broken** | **kill it** |

Low activation means people *wanted* it — they joined — and then could not
start. You cannot tune your way out of that.

### Why each of the other three thresholds exists

**n ≥ 50** — never kill on noise. Below that, the verdict is "leave it running,
not enough data to judge". An archetype is never quietly deleted for being new.

**2 city tiers** — a challenge that thrives in metros and dies in smaller cities
is a **targeting** problem, not a dead concept. Killing on the overall number
deletes something that works for half the user base.

**2 weeks** — so one bad instance (a festival clash, an app outage, a heatwave)
can't condemn an archetype that's otherwise fine.

If activation is below 40% but the corroboration isn't there, the verdict is
**tune, not retire**, and it says so on screen.

### Safety outranks all of it

The overshoot guardrail is checked **first** — before the kill rule and before
the score. A challenge with an excellent score and 19% of participants doing 2×
target goes to review regardless of how well it's performing.

### Three real examples

| | activation | joins | tiers | weeks | verdict |
|---|---|---|---|---|---|
| ✕ | 31% | 118 | 2 | 4 | **RETIRE** — all four clauses hold |
| ⚠ | 31% | 94 | **1** | 3 | **TUNE** — same activation, only ever ran in metros |
| ⚠ | 78% | — | — | — | **REVIEW** — score 0.73, but 19% at 2×+ target |

### Retiring is reversible, and humans can overrule

Retiring removes that `mechanic × metric × difficulty` from future generation.
An operator can override in **both** directions: retire something the data
hasn't condemned, or keep something the rule wants gone because the real fix is
targeting rather than deletion.

**Overrides stay visible on the board rather than disappearing once taken.** An
operator decision that vanishes is one nobody can question later, and these are
exactly the calls the data didn't justify on its own.

---

## 17. The loop that closes itself

This is the part with no human in it.

```
outcomes → a weight per archetype → the generator's weighted draw → next week's slate
```

- An archetype's weight is roughly `0.5 + repeat rate + (activation × 0.5)`,
  centred so that around 1.0 is normal.
- A "tune" verdict caps the weight at 0.6.
- Below **0.05**, the archetype is dropped from the candidate pool entirely.
- Fewer than 10 joins and we don't reweight at all — not enough signal.
- Manual promote sets 1.8, manual demote sets 0.3, and both take effect
  immediately rather than waiting for evidence, because a human override is a
  statement about something we don't yet have the data to judge.

**This is why the app can honestly tell a participant that finishing a challenge
is a vote on what gets built next week.** It's not a nice line — it's what the
code does.

---

## 18. What we deliberately do not measure

- **Joins as success.** The easiest number to move and the easiest to fake. Make
  the button bigger and joins go up while nothing improves.
- **Daily active users.** Goes up when you send more notifications.
- **Total minutes logged.** Goes up when people overtrain.

Every one of them rises when you do the wrong thing. That's the test for whether
a metric belongs on the dashboard.

---

## 19. Things that are weak, and what I'd do about them

Being straight about this, because a framework you can't criticise isn't a
framework.

### The feedback loop runs on the wrong clock

Repeat rate is the north star, and you cannot observe it until a challenge has
finished and a re-join window has passed — **two to five weeks**. The generator
refreshes **weekly**.

So on any given Monday, the only signals with enough data to reweight anything
are activation (48 hours) and midpoint survival (a few days). Which means the
loop is, in practice, mostly optimising **activation** — the exact metric the
too-easy guardrail exists to protect against.

The guardrail stops the degenerate case. It's a brake, not a steering wheel.

**What I'd do with another week:** find a leading indicator for repeat —
something visible inside the first week that predicts whether someone comes
back. First candidate: whether they opened the challenge on day 3 without being
prompted by a notification. Second: the *shape* of the effort distribution in
days 1–5, since "tried and nearly made it" and "tried once and gave up" look
identical in an average and completely different in a histogram. Then re-check
that proxy against real repeat rate periodically, so the fast signal stays
honest instead of drifting into the same trap.

### The simulation is circular

Covered in [section 14](#14-where-the-fake-users-come-from). It validates the
plumbing, not the thesis.

### Archetype grouping is a judgment call

`mechanic × metric × difficulty` gives about 45 groups. Too fine and each one
gathers evidence slowly; too coarse and you kill a good variant along with a bad
one. That split was chosen by judgment, not by measuring how fast evidence
actually accumulates at realistic traffic.

### "Metro means desk worker" is a rough proxy

It's the only public signal that correlates with office work at all. It's
defensible and it's not precise.

### The daily log is typed, not synced

In the real product this would read from the phone's health data. Here you type
the number. It's the biggest gap between this prototype and a shipping app.

---

## 20. Where everything lives in the code

| What | File |
|---|---|
| The five metrics, safety numbers, target maths | `src/domain/policy.ts` |
| The seven mechanics and their conditions | `src/domain/mechanics.ts` |
| Building the weekly slate | `src/domain/skeleton.ts` |
| Weather, air quality, festivals — the API calls | `src/domain/signals.ts` |
| Turning those into flags; cities, seasons | `src/domain/context.ts` |
| Typed goal → challenge | `src/domain/authoring.ts` |
| Progress, streaks, what a participant sees | `src/domain/progress.ts` |
| **The health framework and the kill rule** | `src/health/framework.ts` |
| Working out the funnel from the raw log | `src/health/compute.ts` |
| Deciding whether a day counted | `src/health/activation.ts` |
| Talking to Gemini | `src/composer/gemini.ts` |
| Names without any AI | `src/composer/deterministic.ts` |
| The fake users | `scripts/seed.ts` |
| The participant app | `src/app/(app)/` |
| The operator console | `src/app/ops/` |
| The "how it works" panels in the app | `src/components/explainers/` |

### Things you can run in a terminal

```bash
npx tsx scripts/check-slate.ts       # slate variety and week-to-week novelty
npx tsx scripts/check-authoring.ts   # the brief's typed goals, end to end
npx tsx scripts/check-health.ts      # the health table and decision queue
npx tsx scripts/check-signals.ts     # live weather vs seasonal norms, per city
```

---

## The whole thing in one page

**Public facts** — weather, air quality, festivals, city, season — become a
handful of yes/no flags. Those flags rule out the challenge shapes that don't
fit. What survives gets weighted by how well that kind of challenge has actually
performed, drawn four at a time under hard variety rules, and checked against
safety limits that make an unsafe challenge unrepresentable rather than merely
forbidden.

Only then does an AI see anything, and all it's allowed to write is a name and a
sentence.

A person joins. Their target is a small, capped step up from their own normal —
guessed from one onboarding question on day one, then measured and corrected
over the first three days. Every day they log is scored against a bar that sits
above what they'd accrue by accident and below the goal they were shown.

Those joins and those days roll up into a funnel per archetype. Four numbers do
four different jobs, one of them can kill, and the one that can kill needs
corroboration across cities and weeks before it fires. Safety outranks all of it.

The results feed straight back into the weighted draw — so next Monday's four
challenges are chosen partly by which challenges people actually finished, and
nobody wrote any of them.
