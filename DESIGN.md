# One page: the decision I'm proudest of, and the one I'd revisit

---

## Proudest: the model suggests, the code decides

The obvious way to build this is to ask a good AI model for a fitness challenge
and then check what comes back. I built it the other way round.

Plain code puts together a **complete** challenge first — what's being measured,
how long it runs, the daily target, the finish rule, how hard it is. Only then
does the model see anything, and all it's asked for is a **name and a one-line
pitch**.

That isn't a convention I stuck to by being careful. It's the shape of the
function:

```ts
interface ChallengeComposer {
  dress(skeletons: Skeleton[], ctx: ChallengeContext):
    Promise<{ dressings: { name: string; pitch: string }[] }>;
}
```

It receives a finished challenge and returns two strings. There is no way for it
to hand back a metric, a number, a duration or a rule, because the thing it
implements doesn't have anywhere to put them. The worst a confused, jailbroken
or rate-limited model can do to this product is give a challenge a boring name.

### Why I went this way — three things that actually happened

**1. Given freedom, it invented something unmeasurable.** Asked for a metric
with no constraints, Gemini replied `"metric": "Minutes of indoor air-purified
yoga and deep breathing"`. It reads well. It is completely impossible for a
phone to track. Once the metric could only be one of five fixed values, the
model had no choice but to pick a real one.

**2. The same question got different answers a minute apart.** The input "do 100
pushups every single day no rest days" came back as *workouts* on one call and
*sleep* on the next. Same model, same prompt, same minute. Anything
safety-critical sitting downstream of that is a coin flip. That's why the model's
reading of a typed goal is now cross-checked against the actual words, and why
risk signals from both sources are combined rather than compared.

**3. Mid-build, the API started refusing me.** The free tier for the bigger model
is about 20 requests a day. Nothing broke. The app logged why and fell back to
writing its own names. That was the architecture paying for itself in the least
glamorous way possible.

### What it buys: the two hard rules stop being requests

The brief demands challenges be **trackable** and **safe**. In most systems
those would be lines in a prompt — polite requests to a system that is
non-deterministic by design.

Here they're arithmetic:

**Trackable.** There are exactly five things a challenge can measure, fixed in
the code. That's why there is no "reject the crash diet" branch anywhere in this
repo — a crash diet has no way to be written down. It isn't refused; it's
unsayable.

**Safe.** Every target is a small step up from what *you* already do, capped at
+20%. "Run 20km every day" isn't blocked by a rule. There is no path through the
arithmetic that arrives there.

The difference matters more than it looks. A rule that rejects bad things can be
forgotten, worked around, or talked past. A thing that can't be expressed stays
impossible even when the next person adds a feature without reading the docs.

### The evidence I trust most: it caught *my* mistake

The generator produced a challenge asking for **three workouts a day, on ten
days out of thirteen**. It passed the safety check.

A limit had been written meaning "per week" and was being read as "per day". A
units mismatch walked straight through the gate — not a model failure, mine. The
fix was to make workouts a strict yes/no per day, express volume through *how
many days* are required, and add a rule that a consecutive-day streak on a
training metric is invalid by construction.

I'd rather report that than a clean run. A safety story is only worth anything
if you can show it catching something.

### What this decision costs — and why I paid it anyway

Being honest about the trade, because I think it's the interesting part.

**The names are duller than they'd be if I let the model run.** "Five Walking
Days" is true and checkable and slightly flat. A free-running model would write
better copy. I gave that up on purpose, because copy is recoverable and a
dangerous challenge isn't.

**It looks like under-using AI.** The brief says AI-native approaches are
expected, and I've confined the model to two strings. My argument is that
"AI-native" should mean *putting the model where its failure mode is survivable*,
not *putting it everywhere*. It's doing the job it's genuinely best at — writing
for humans — and none of the jobs where being wrong once in twenty is a health
incident.

**The real ceiling is now my mechanic library, not the model.** If the seven
challenge shapes I chose are wrong, no amount of model quality rescues it. I've
moved the risk from "the model does something stupid" to "I did something
stupid" — but my mistakes are visible in a diff, reviewable, and don't change
between two runs.

---

## Would revisit: the feedback loop runs on the wrong clock

I'm confident about the health framework. I'm much less confident about the
**loop that feeds it back into generation**, and the reason is a timing problem I
designed in and couldn't get out of in a weekend.

**The north star is repeat rate** — did this person come back for another
challenge? It's the only number that measures habit forming, and habit forming
is the entire strategic bet.

**But you cannot see it for two to five weeks.** A challenge has to end, and
then a re-join window has to pass.

**The generator refreshes weekly.**

So on any given Monday, the only signals with enough data to change anything are
activation (48 hours) and midpoint survival (a few days). Which means the loop is
mostly optimising **activation**.

And a generator rewarded on activation will, given enough turns, work out that
**trivially easy challenges maximise it**. Perfect activation, zero habit.
That's the classic failure where a system learns to satisfy the measurement
instead of the goal.

### What I have, and why it isn't enough

Any archetype clearing 90% activation *and* 85% completion is flagged too easy
and demoted rather than promoted.

That's a **brake, not a steering wheel**. It stops the runaway case. It does
nothing to make the loop actively pull toward habit forming — it just prevents
the most obvious way of failing.

### Why this is the one I'd fix first

Every other weakness in this system is **static**. The simulation is circular
today and will be exactly as circular next month. "Metro means desk worker" is a
rough proxy today and equally rough later.

This one **gets worse the longer it runs**. Every week the loop turns, it nudges
the generator a little further toward easy. A flaw that compounds beats a flaw
that sits still, every time.

### What I'd actually do

Find a **leading indicator for repeat** — something visible inside the first week
that predicts whether someone comes back.

Two candidates:

1. **Day-3 voluntary re-engagement.** Did they open the challenge on day three
   without a notification prompting them? Coming back unprompted is the smallest
   observable version of the thing repeat rate measures.
2. **The shape of the effort spread in days 1–5.** "Tried and nearly made it" and
   "tried once and gave up" look identical in an average and completely
   different in a histogram. The mean throws away exactly the information that
   distinguishes a fixable target from a broken concept.

Then — and this is the part that keeps it honest — **periodically re-check that
proxy against real repeat rate**. A fast proxy that nobody re-validates drifts
into being its own target, which is the same trap one level up. The fix for
Goodhart's law isn't a better proxy; it's a proxy you keep auditing.

---

## The thing that unsettled me most

Not a decision — a lesson, and it happened twice in one week.

I made "every card must be a different metric" a hard rule, to stop the weekly
slate being three walking challenges in a row. It worked. It also **silently
switched off the localisation.**

Only four metrics are usable and the slate holds four, so every slate now had
exactly one of each — and the code that decides which metrics suit monsoon or
bad air had nothing left to decide. Measured across 20 weeks, Mumbai in monsoon
produced an **identical** mix to a clear week.

The code still ran. It still computed sensible numbers. It just couldn't change
anything a person would ever see.

Then it happened again, smaller. I hand-wrote a worked example for the health
framework showing that the composite score would rank a too-easy challenge above
a good one. When I ran those exact numbers through the real function, the good
one scored higher. My illustration of the system's flaw was itself wrong.

**Both were invisible from reading the code, and obvious from running it.**

That's the habit I'd take to the next thing: a safeguard that executes but has
no effect looks exactly like one that works, from the inside. The only way to
tell the difference is to measure the output over enough cases and check that it
actually moved.
