import { randomUUID } from "node:crypto";
import { getComposer } from "@/composer";
import { CITIES, isoWeek, resolveContext } from "@/domain/context";
import { METRIC_META, targetForDay } from "@/domain/policy";
import { makeRng } from "@/domain/rng";
import { buildSlate } from "@/domain/skeleton";
import type { Challenge, MechanicId, MetricId } from "@/domain/types";
import { currentDay, resetAll, setDay } from "@/db";
import {
  recentArchetypes,
  saveActivity,
  saveChallenge,
  saveJoin,
  saveUser,
} from "@/db/repo";
import { isQualifying } from "@/health/activation";

/* ════════════════════════════════════════════════════════════════
   SIMULATOR

   Generates the join and activity data the operator screen reads.
   The brief says the framework matters, not the numbers — so the
   goal here is a REALISTIC SPREAD (some challenges thriving, some
   dying, one unsafe) rather than plausible-looking noise.

   Every behavioural assumption below is stated and defensible:
   these are the claims the simulated data encodes, and they are the
   part a reviewer should push back on, not the random draws.
   ════════════════════════════════════════════════════════════════ */

const rng = makeRng(20260809);

/** Baseline daily adherence by user type. */
const ARCHETYPE_ADHERENCE = {
  committed: 0.85,
  casual: 0.55,
  lapser: 0.3,
} as const;
type SimArchetype = keyof typeof ARCHETYPE_ADHERENCE;

/* CLAIM: social mechanics have genuine cold-start friction. A
   head-to-head needs a rival before you can begin; a team total
   needs a team. That friction hits ACTIVATION specifically — people
   join, then cannot start — which is exactly the failure the kill
   rule is designed to detect. */
const START_FRICTION: Record<MechanicId, number> = {
  head_to_head: 0.34,
  team_total: 0.72,
  progression: 0.9,
  accumulation: 0.95,
  streak: 1.0,
  n_of_m: 1.0,
  comeback_reset: 1.05,
};

const DIFFICULTY_FACTOR = { easy: 1.05, moderate: 0.9, hard: 0.72 } as const;

/* CLAIM: competition drives overexertion. Grinders — users who blow
   well past target — cluster in progression challenges on steps,
   where the ladder invites racing ahead. This is what trips the
   safety guardrail. */
function grinderRate(mechanic: MechanicId, metric: MetricId): number {
  if (mechanic === "progression" && metric === "steps") return 0.24;
  return 0.04;
}

const AMBIENT_BY_METRIC: Record<MetricId, [number, number]> = {
  steps: [2200, 4200],
  active_minutes: [8, 22],
  workouts_logged: [0, 1],
  sleep_hours: [5.8, 7.2],
  streak_days: [0, 1],
};

function ambientFor(metric: MetricId): number {
  const [lo, hi] = AMBIENT_BY_METRIC[metric];
  return lo + rng() * (hi - lo);
}

type SimUser = {
  id: string;
  cityId: string;
  tier: string;
  archetype: SimArchetype;
  ambient: number;
};

function makeUsers(count: number): SimUser[] {
  const users: SimUser[] = [];
  for (let i = 0; i < count; i++) {
    const city = CITIES[Math.floor(rng() * CITIES.length)];
    const r = rng();
    const archetype: SimArchetype =
      r < 0.25 ? "committed" : r < 0.75 ? "casual" : "lapser";
    users.push({
      id: `u_${i}`,
      cityId: city.id,
      tier: city.tier,
      archetype,
      ambient: 1,
    });
    saveUser({
      id: `u_${i}`,
      cityId: city.id,
      tier: city.tier,
      selfReportedTier:
        archetype === "committed" ? "active" : archetype === "casual" ? "light" : "sedentary",
      constraints: [],
      simArchetype: archetype,
      simAmbient: 1,
    });
  }
  return users;
}

async function main() {
  console.log("resetting…");
  resetAll();

  /* Seeding defaults to the offline composer: it is fast, free and
     reproducible, which is what you want from a seed. Pass --llm to
     dress the seeded slate with Gemini for a nicer-looking demo. */
  if (!process.argv.includes("--llm")) process.env.COMPOSER = "deterministic";
  const composer = getComposer();
  console.log(`composer: ${composer.id}`);

  const users = makeUsers(1400);
  const challenges: (Challenge & { startDay: number })[] = [];

  /* Six weekly slates across four cities — two metros, two tier-2 —
     so archetypes accumulate evidence across both tiers and several
     weeks, which is what the kill rule requires. */
  const cities = ["mumbai", "delhi", "indore", "pune"];
  const baseDate = new Date("2026-06-29");

  for (let week = 0; week < 6; week++) {
    const date = new Date(baseDate);
    date.setDate(date.getDate() + week * 7);

    for (const cityId of cities) {
      const ctx = resolveContext(cityId, date);
      const city = CITIES.find((c) => c.id === cityId)!;
      const weekSeed = isoWeek(date);
      const { skeletons } = buildSlate(ctx, weekSeed, {
        slateSize: 4,
        recentArchetypes: recentArchetypes(ctx.contextKey, 2, weekSeed),
      });

      const { dressings } = await composer.dress(skeletons, ctx);

      skeletons.forEach((s, i) => {
        const c: Challenge = {
          ...s,
          id: randomUUID(),
          name: dressings[i]?.name ?? "Untitled Challenge",
          pitch: dressings[i]?.pitch ?? "",
          composedBy: composer.id,
          reshapeNotice: null,
          createdAt: new Date().toISOString(),
        };
        saveChallenge(c, {
          cityId,
          tier: city.tier,
          startDay: week * 7,
        });
        challenges.push({ ...c, startDay: week * 7 });
      });
    }
    process.stdout.write(`  week ${week + 1}/6 slates built\n`);
  }

  console.log(`${challenges.length} challenges across ${cities.length} cities`);

  /* ── Joins ──────────────────────────────────────────────────── */
  let joinTotal = 0;
  for (const c of challenges) {
    const cityId = c.contextKey.split(":")[0];
    const pool = users.filter((u) => u.cityId === cityId);
    if (pool.length === 0) continue;

    // Join appetite is driven by the pitch, not the difficulty —
    // people join things that sound good and only then discover
    // whether they can start. That gap is the whole point.
    const joinRate = 0.16 + rng() * 0.1;
    for (const u of pool) {
      if (rng() > joinRate) continue;
      // Some join a day or two late.
      const joinedDay = c.startDay + (rng() < 0.75 ? 0 : Math.floor(rng() * 3));
      saveJoin(u.id, c.id, joinedDay);
      joinTotal++;

      simulateParticipant(u, c, joinedDay);
    }
  }
  console.log(`${joinTotal} joins simulated`);

  setDay(6 * 7 + 30); // far enough that every challenge has ended
  console.log(`clock at day ${currentDay()}`);
}

function simulateParticipant(
  u: SimUser,
  c: Challenge & { startDay: number },
  joinedDay: number,
) {
  const meta = METRIC_META[c.metric];
  const ambient = ambientFor(c.metric);

  /* The simulated cohort is modelled as EXISTING users: their phone
     has been counting since long before they joined, so their baseline
     is known on day 0 and no calibration window applies. Only someone
     brand new to the app runs at the floor for the first few days.

     What does change here is the target CURVE — resolving one flat
     target outside the day loop is what made every "progression"
     challenge secretly flat, and had the operator dashboard scoring a
     ramp that never happened. */
  const isGrinder = rng() < grinderRate(c.mechanic, c.metric);
  const base =
    ARCHETYPE_ADHERENCE[u.archetype] *
    START_FRICTION[c.mechanic] *
    DIFFICULTY_FACTOR[c.difficulty];

  const rows = [];
  for (let day = 0; day < c.durationDays; day++) {
    const absoluteDay = c.startDay + day;
    if (absoluteDay < joinedDay) continue;

    /* Adherence decays with time; committed users decay slower.
       Calibrated so that committed users can finish a moderate
       challenge and casual users usually cannot — an earlier, harsher
       curve drove completion to 0% across every archetype, which made
       the completion diagnostic carry no information at all. */
    const decay = Math.exp(-day * (u.archetype === "committed" ? 0.015 : 0.035));
    const p = base * decay;

    const { value: target } = targetForDay(c, day, ambient);

    let value: number;
    if (rng() < p) {
      value = isGrinder
        ? target * (2.0 + rng() * 0.8)
        : target * (0.85 + rng() * 0.45);
    } else {
      // Not participating — but a phone still logs ambient activity.
      // This is precisely why the qualifying floor exists.
      value = meta.passive ? ambient * (0.7 + rng() * 0.5) : 0;
    }

    if (c.metric === "sleep_hours") value = Math.min(value, 9.2);

    rows.push({
      userId: u.id,
      challengeId: c.id,
      dayIndex: day,
      metric: c.metric,
      value,
      targetThatDay: target,
      isQualifying: isQualifying({
        metric: c.metric,
        value,
        targetThatDay: target,
        ambientBaseline: ambient,
        longestBoutMinutes: meta.minBoutMinutes ? value : undefined,
      }),
    });
  }
  if (rows.length) saveActivity(rows);
}

main();
