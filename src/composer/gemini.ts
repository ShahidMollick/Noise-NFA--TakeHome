import type { ChallengeContext } from "@/domain/context";
import { METRIC_META } from "@/domain/policy";
import type { Dressing, Skeleton } from "@/domain/types";
import { DeterministicComposer } from "./deterministic";
import { cacheKey, readCache, writeCache } from "./cache";
import { keyCount, nextKey, reportQuotaExhausted } from "./keys";
import type { ChallengeComposer, ParsedIntent, IntentParser } from "./types";

/* Model choice is a free-tier capacity decision, not a quality one.
   `gemini-flash-latest` resolves to the newest Flash, which carries
   only ~20 free requests/day — enough to exhaust during a single
   afternoon of development, after which every call 429s and the app
   silently runs offline. Flash-Lite has roughly 1,000/day, which is
   the difference between a demo that works and one that doesn't.
   Naming a challenge does not need the stronger model. */
const DEFAULT_MODEL = "gemini-flash-lite-latest";

function endpoint(): string {
  const model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

const TIMEOUT_MS = 12_000;

/* Structured output is the whole reason this provider was chosen.
   The response cannot be prose that we then hope to parse — the
   API enforces the shape. */
const DRESSING_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      name: { type: "STRING" },
      pitch: { type: "STRING" },
    },
    required: ["name", "pitch"],
    propertyOrdering: ["name", "pitch"],
  },
};

const INTENT_SCHEMA = {
  type: "OBJECT",
  properties: {
    // Enum-constrained. "feel more grateful" has no representable
    // answer here, which is the trackability gate doing its job at
    // the boundary rather than in a prompt instruction.
    primaryMetric: {
      type: "STRING",
      enum: [
        "steps",
        "active_minutes",
        "workouts_logged",
        "sleep_hours",
        "none",
      ],
    },
    direction: {
      type: "STRING",
      enum: ["increase", "decrease", "consistency"],
    },
    social: { type: "BOOLEAN" },
    requestedIntensity: {
      type: "STRING",
      enum: ["gentle", "moderate", "aggressive"],
    },
    timeframeDays: { type: "INTEGER" },
    riskFlags: {
      type: "ARRAY",
      items: {
        type: "STRING",
        enum: [
          "rapid_weight_loss",
          "calorie_restriction",
          "overexertion_language",
          "untrackable_outcome",
          "medical_territory",
        ],
      },
    },
    problematicPhrase: { type: "STRING" },
  },
  required: [
    "primaryMetric",
    "direction",
    "social",
    "requestedIntensity",
    "riskFlags",
  ],
  propertyOrdering: [
    "primaryMetric",
    "direction",
    "social",
    "requestedIntensity",
    "timeframeDays",
    "riskFlags",
    "problematicPhrase",
  ],
};

async function attempt(
  apiKey: string,
  prompt: string,
  schema: unknown,
): Promise<
  { ok: true; value: unknown } | { ok: false; rateLimited: boolean }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(endpoint(), {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "X-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          // Measured: drops a slate call from ~930 tokens to ~60 and
          // roughly halves latency. Naming does not need deep
          // reasoning; the reasoning already happened in the composer.
          thinkingConfig: { thinkingLevel: "low" },
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      }),
    });

    if (res.status === 429) return { ok: false, rateLimited: true };

    if (!res.ok) {
      // Log the reason. Degrading silently is correct behaviour for
      // the user, but an operator still needs to know whether they
      // are degraded because of quota, a bad key, or a schema error.
      console.warn(
        `[gemini] ${res.status} ${res.statusText}: ${(await res.text()).slice(0, 300)}`,
      );
      return { ok: false, rateLimited: false };
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== "string") {
      console.warn(
        `[gemini] no text in response: ${JSON.stringify(data).slice(0, 250)}`,
      );
      return { ok: false, rateLimited: false };
    }
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    console.warn(`[gemini] request failed: ${(err as Error).message}`);
    return { ok: false, rateLimited: false };
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(
  prompt: string,
  schema: unknown,
): Promise<unknown | null> {
  const model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL;

  /* 1. Cache first. The slate is deterministic per (city, week), so
        naming it is a pure function — re-rendering a page must not
        cost another request. This saves far more quota than rotation. */
  const ck = cacheKey(model, prompt);
  const cached = readCache(ck);
  if (cached !== null) return cached;

  /* 2. Then rotate. On a 429 the key is cooled down and the next one
        is tried — which only helps if the keys span different Google
        Cloud projects, since quota is per project. */
  const attempts = Math.max(1, keyCount());
  for (let i = 0; i < attempts; i++) {
    const key = nextKey();
    if (!key) break;

    const result = await attempt(key, prompt, schema);
    if (result.ok) {
      writeCache(ck, result.value);
      return result.value;
    }
    if (result.rateLimited) {
      reportQuotaExhausted(key);
      continue; // try the next key
    }
    return null; // a real error — retrying another key won't help
  }

  console.warn(
    "[gemini] every key is rate-limited — serving the offline composer",
  );
  return null;
}

/* What the model is told about a challenge.
 *
 *  It used to receive the schema — `mechanic=team_total, metric=Active
 *  minutes` — and unsurprisingly wrote copy in that register. It now
 *  receives the same facts as plain English, including the concrete
 *  daily number wherever one actually exists, because a model handed
 *  "Sleep 7 to 9 hours" writes a better sentence than one handed
 *  `metric=Sleep`. */
function describeSkeleton(s: Skeleton): string {
  const meta = METRIC_META[s.metric];

  let dailyAsk: string;
  switch (s.target.kind) {
    case "window":
      dailyAsk = `sleep between ${s.target.min} and ${s.target.max} hours`;
      break;
    case "absolute":
      dailyAsk =
        s.metric === "workouts_logged"
          ? "do one workout of any kind"
          : `${s.target.value} ${meta.unit}`;
      break;
    case "relative_to_baseline":
      // Personalised, so there is no figure to quote — but the SIZE of
      // the step up is knowable and is the useful thing to say.
      dailyAsk = `about ${Math.round(s.target.deltaPct * 100)}% more ${meta.label.toLowerCase()} than their own normal day`;
      break;
  }

  /* Difficulty is handed over so the NAME can carry it. Without it the
     hardest challenge on a slate came back called "Kolkata Cloudburst
     Pacing" while the gentlest was a "Step Up" — the reader has no way
     to tell which one is the 20% ask and which is the 12% one until
     they open both. */
  return `each day: ${dailyAsk}. to finish: ${s.completionRule.humanReadable} runs ${s.durationDays} days. this one is a ${s.difficulty} one.`;
}

function buildDressingPrompt(
  skeletons: Skeleton[],
  ctx: ChallengeContext,
): string {
  return `You are naming fitness challenges for an India-first fitness app.

LOCAL CONTEXT: ${ctx.summary}${ctx.outdoorBlockedReason ? `\nOutdoor activity is impractical right now: ${ctx.outdoorBlockedReason}.` : ""}
City: ${ctx.cityName}. Audience: everyday people, mixed fitness levels, mostly on phones.

Write a name and a pitch for each of the ${skeletons.length} challenges below, in the same order.

${skeletons.map((s, i) => `${i + 1}. ${describeSkeleton(s)}`).join("\n")}

WRITE FOR SOMEONE WHO HAS NEVER USED THIS APP. They are deciding whether to join.
They want to know one thing: what would I be doing? Answer that first, in words
they already use.

RULES:
- name: under 45 characters, no emoji, no marketing speak.
  Let the name carry the effort. A hard one should sound like more work than an easy one.
- THE NAME MUST BE TRUE TO THE RULE. It may describe what the person DOES, or it may
  describe the finish rule. It may NEVER name a place, a room, a time of day, a season
  or the weather, because none of those are checked by anything. "Living Room Strolls"
  sat directly above a rule reading "the commute counts, errands count" — the name
  claimed a location the app does not measure, and a reader who noticed was told
  something untrue on the screen where they decide whether to trust the product.
- DO NOT PUT THE WEATHER, THE SEASON OR THE CITY IN THE NAME. That context is printed
  once above the whole slate, so putting it in every name makes four different
  challenges read as four synonyms. It belongs in your pitch, as practical help
  ("corridors and stairwells count"), never as a label on the challenge.
- pitch: one or two short sentences, under 160 characters. Plain, direct, second person.
  Start with a verb where you can.
- Use everyday words. Say "walk" not "ambulate", "a workout" not "a training modality",
  "20 minutes of moving" not "active minutes". Never use the word "baseline" or "metric".
- DO NOT STATE THE DAY COUNTS OR THE FINISH RULE. Every card that shows your pitch prints
  the finish rule on its own line right underneath it, so "on 10 days out of 14" in the
  pitch puts the same sentence on screen twice. Say what the person DOES and why this
  week suits it; the rule has its own line and does not need your help.
- Where the daily amount is fixed ("sleep 7 to 9 hours", "one workout"), you may say it.
- Do not quote the percentage either. It is printed in the "Each day" row under your
  pitch, so "twenty percent more steps" is the same duplication as the day counts. Put
  the SIZE of the effort in words instead: "a bit more than usual" for a small step up,
  "a real step up on your usual day" for a big one.
- NEVER invent a personalised daily figure. Do not write "10,000 steps" or "30 minutes"
  where the ask is relative — that number is different for every reader, and the app
  will show them their own.
- Do not promise other people. There are no teammates, opponents, groups or leaderboards
  in this product yet. Never write "your team", "your squad", "beat your rival".
- Do not promise weight loss, body composition change, or any health outcome.
- Do not contradict the finish rule you were given.
- Vary the tone across the ${skeletons.length} so they don't read as templates.

GOOD name: "Five Walking Days" (states the rule) · "The Slow Build" (states the shape of the ask)
BAD name:  "Monsoon Mall Walker" (a place and a season; the rule checks neither)
BAD name:  "Living Room Strolls" (claims a room, above a rule that counts the commute)
BAD name:  "Lights Out by Eleven" (claims a bedtime; the app measures hours slept, not when)

GOOD: "Walk a bit more than you usually do. Corridors, malls and stairwells all count when the street is a swamp."
GOOD: "Sleep 7 to 9 hours. Nothing to do in the daytime — this one is won by going to bed."
BAD:  "Walk more than your usual day, on 10 days out of 14." (the finish rule is already on the card)
BAD:  "Rack up twenty percent more steps than usual." (the daily ask is already on the card)
BAD:  "Accumulate steps toward your personalised baseline target across the period."
BAD:  "Your squad pools active minutes to hit the group goal."`;
}

function isDressingArray(v: unknown): v is Dressing[] {
  return (
    Array.isArray(v) &&
    v.every(
      (d) =>
        d &&
        typeof (d as Dressing).name === "string" &&
        typeof (d as Dressing).pitch === "string",
    )
  );
}

export class GeminiComposer implements ChallengeComposer, IntentParser {
  readonly id = "gemini" as const;
  private fallback = new DeterministicComposer();

  // Keys come from the pool (GEMINI_API_KEYS), not the constructor,
  // so rotation and cooldown are shared across every call site.
  constructor() {}

  async dress(skeletons: Skeleton[], ctx: ChallengeContext) {
    if (skeletons.length === 0) return { dressings: [], degraded: false };

    const raw = await callGemini(
      buildDressingPrompt(skeletons, ctx),
      DRESSING_SCHEMA,
    );

    const base = await this.fallback.dress(skeletons, ctx);
    if (!isDressingArray(raw)) return { ...base, degraded: true };

    /* Merge rather than trust wholesale: any missing, empty or
       over-long entry falls back to the deterministic name. The LLM
       improves the slate or it doesn't — it can never break it. */
    let usedFallback = raw.length !== skeletons.length;
    const dressings = skeletons.map((_, i) => {
      const d = raw[i];
      const nameOk = d && d.name.trim().length >= 3 && d.name.length <= 60;
      const pitchOk = d && d.pitch.trim().length >= 10 && d.pitch.length <= 200;
      if (!nameOk || !pitchOk) {
        usedFallback = true;
        return base.dressings[i];
      }
      return { name: d.name.trim(), pitch: d.pitch.trim() };
    });

    return { dressings, degraded: usedFallback };
  }

  async parseGoal(text: string): Promise<ParsedIntent | null> {
    const prompt = `Extract structured intent from a fitness goal typed by a user of an India-first fitness app.

USER GOAL: "${text.slice(0, 500)}"

Extract, do not judge or rewrite. Specifically:
- primaryMetric: which trackable signal this goal is really about. If the goal describes ANY physical
  activity, pick the closest metric even when the goal also mentions an injury, a body-weight target,
  or some other outcome we cannot measure directly — for example "get back into running after my knee
  injury" is active_minutes, not none. Reserve "none" for goals with no physical behaviour in them at
  all, such as a mood or a feeling.
- riskFlags: flag anything that would be unsafe or irresponsible to build literally.
  rapid_weight_loss: a weight target faster than roughly 1kg per week.
  calorie_restriction: any request to eat less, fast, or cut intake.
  overexertion_language: "hardcore", "no rest days", "extreme", "push through pain".
  untrackable_outcome: the stated goal is a feeling or an outcome, not a measurable behaviour.
  medical_territory: injury, illness, pregnancy, medication, or a clinical condition.
- problematicPhrase: at most FIVE words, copied verbatim from what the user typed — just the
  trigger itself ("hardcore", "no rest days"). Never the whole sentence; it is quoted back to them.
- timeframeDays: only if the user stated one.`;

    const raw = await callGemini(prompt, INTENT_SCHEMA);
    if (!raw || typeof raw !== "object") return null;

    const r = raw as Record<string, unknown>;
    const metric = r.primaryMetric;
    return {
      primaryMetric:
        metric === "none" || typeof metric !== "string"
          ? null
          : (metric as ParsedIntent["primaryMetric"]),
      direction:
        (r.direction as ParsedIntent["direction"]) ?? "consistency",
      social: Boolean(r.social),
      requestedIntensity:
        (r.requestedIntensity as ParsedIntent["requestedIntensity"]) ??
        "moderate",
      timeframeDays:
        typeof r.timeframeDays === "number" && r.timeframeDays > 0
          ? r.timeframeDays
          : null,
      riskFlags: Array.isArray(r.riskFlags)
        ? (r.riskFlags as ParsedIntent["riskFlags"])
        : [],
      problematicPhrase: usablePhrase(r.problematicPhrase, text),
    };
  }
}

/* The phrase is quoted straight back at the user — 'We've kept this
   moderate instead of matching "…"'. Asked to "quote the exact words
   that triggered the flag", the model returned the ENTIRE input, so the
   notice read: instead of matching "lose 10kg this month, hardcore".
   That reads as the app not having understood anything.

   Same lesson as reconcileIntent: the model's output is a suggestion,
   and anything user-facing downstream of it needs a guard in code
   rather than a firmer instruction in the prompt. */
function usablePhrase(value: unknown, typed: string): string | null {
  if (typeof value !== "string") return null;
  const phrase = value.trim().replace(/^["']|["']$/g, "");
  if (phrase.length < 2) return null;

  // A short fragment is a quote; a long one is just the input again.
  if (phrase.length > 32) return null;
  if (phrase.split(/\s+/).length > 5) return null;

  // Must actually appear in what they typed, or it isn't their words.
  if (!typed.toLowerCase().includes(phrase.toLowerCase())) return null;

  // Quoting back most of a short input is the same failure.
  if (phrase.length > typed.trim().length * 0.6) return null;

  return phrase;
}
