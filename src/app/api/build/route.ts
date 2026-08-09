import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getComposer, getIntentParser } from "@/composer";
import { currentDay } from "@/db";
import { getParticipant } from "@/db/participant";
import { saveChallenge } from "@/db/repo";
import {
  buildFromIntent,
  parseGoalHeuristically,
  reconcileIntent,
} from "@/domain/authoring";
import { cityById, resolveContext } from "@/domain/context";
import { fetchLiveSignals } from "@/domain/signals";
import { METRIC_META } from "@/domain/policy";
import { targetSentence } from "@/domain/progress";
import { targetForDay } from "@/domain/policy";
import type { Challenge, ConstraintFlag } from "@/domain/types";

/* Build-your-own is the same product as the weekly slate, reached from
   a different door: a goal in plain English goes through the identical
   policy gate and comes out as an identical, joinable Challenge. The
   only difference is provenance (`origin: user_authored`), which the
   operator screen segments on and the participant never sees. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const goal = String(body.goal ?? "").slice(0, 500);

  const uid = (await cookies()).get("nfa_uid")?.value;
  const me = uid ? getParticipant(uid) : null;

  const city =
    cityById(String(body.city ?? me?.cityId ?? "")) ?? cityById("bengaluru")!;
  const constraints = (
    Array.isArray(body.constraints) ? body.constraints : (me?.constraints ?? [])
  ) as ConstraintFlag[];

  if (goal.trim().length < 3) {
    return NextResponse.json(
      { error: "Tell us what you want to do." },
      { status: 400 },
    );
  }

  const date = new Date();
  const ctx = resolveContext(city, date, await fetchLiveSignals(city, date));

  /* Stage 1 — the LLM extracts intent. It never returns a challenge. */
  const parser = getIntentParser();
  const raw = await parser?.parseGoal(goal);

  /* The model is reconciled against keyword evidence before anything
     is built: model output is not deterministic, and risk flags are
     unioned so variance always falls toward caution. */
  const { intent, overrode } = raw
    ? reconcileIntent(raw, goal)
    : { intent: parseGoalHeuristically(goal), overrode: false };

  /* Stage 2 — deterministic mapping and the safety gate. */
  const outcome = buildFromIntent(intent, ctx, constraints);

  if (outcome.kind === "refused") {
    return NextResponse.json({ parsedBy: raw ? "gemini" : "offline-keywords", overrode, intent, outcome });
  }

  /* Name and pitch are the only two fields the model is trusted with,
     exactly as on the weekly slate. */
  const composer = getComposer();
  const { dressings } = await composer.dress([outcome.skeleton], ctx);
  const dressing = dressings[0] ?? {
    name: "Your challenge",
    pitch: "Built from what you asked for.",
  };

  /* Persisted immediately, unjoined. A challenge the participant can
     look at but not hold a link to isn't a challenge — and joining
     later must attach to the exact object they were shown, not to a
     re-derivation that a non-deterministic model could shift. */
  const challenge: Challenge = {
    ...outcome.skeleton,
    id: `ua_${randomUUID().slice(0, 12)}`,
    name: dressing.name,
    pitch: dressing.pitch,
    composedBy: raw ? "gemini" : "deterministic",
    reshapeNotice: outcome.reshapeNotice,
    createdAt: new Date().toISOString(),
  };

  saveChallenge(challenge, {
    cityId: city.id,
    tier: city.tier,
    startDay: currentDay(),
  });

  const meta = METRIC_META[challenge.metric];
  return NextResponse.json({
    parsedBy: raw ? "gemini" : "offline-keywords",
    overrode,
    intent,
    outcome: { kind: "built", reshapeNotice: outcome.reshapeNotice },
    challenge: {
      id: challenge.id,
      name: challenge.name,
      pitch: challenge.pitch,
      durationDays: challenge.durationDays,
      metricLabel: meta.label,
      unit: meta.unit,
      completionRule: challenge.completionRule.humanReadable,
      // The opening ask, at the floor, because no baseline exists yet.
      openingTarget: targetSentence(
        challenge,
        targetForDay(challenge, 0, null),
      ),
      isRelative: challenge.target.kind === "relative_to_baseline",
    },
  });
}
