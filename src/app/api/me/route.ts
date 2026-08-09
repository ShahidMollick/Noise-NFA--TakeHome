import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { cityById, nearestCuratedCity } from "@/domain/context";
import {
  ActivityLevel,
  CONSTRAINT_FLAGS,
  type ConstraintFlag,
} from "@/domain/types";
import { upsertParticipant } from "@/db/participant";

/* Identity is a cookie and four facts: city, tier, declared health
   constraints, and roughly how much they move. Those are the only
   participant attributes the policy layer reads, so they are the only
   ones collected. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));

  /* Search reaches anywhere on earth, but a participant has to be
     stored against a city the health engine can segment on — the kill
     rule refuses to fire without a per-tier split, and a population of
     one-person cohorts has no tiers. So an arbitrary place snaps to
     the nearest supported city rather than minting a new one. */
  const city =
    Number.isFinite(Number(body.lat)) && Number.isFinite(Number(body.lon))
      ? nearestCuratedCity(Number(body.lat), Number(body.lon))
      : cityById(String(body.cityId ?? ""));

  if (!city) {
    return NextResponse.json({ error: "Pick a city." }, { status: 400 });
  }

  const constraints = (
    Array.isArray(body.constraints) ? body.constraints : []
  ).filter((c: string): c is ConstraintFlag =>
    (CONSTRAINT_FLAGS as readonly string[]).includes(c),
  );

  /* Optional. Skipping it costs the participant nothing but a
     three-day wait for a personalised number, which is exactly what
     the app did for everyone before the question existed. */
  const level = ActivityLevel.safeParse(body.activityLevel);

  const jar = await cookies();
  const id = jar.get("nfa_uid")?.value ?? `u_${randomUUID().slice(0, 12)}`;

  upsertParticipant({
    id,
    cityId: city.id,
    tier: city.tier,
    constraints,
    activityLevel: level.success ? level.data : null,
  });

  jar.set("nfa_uid", id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return NextResponse.json({ ok: true, id, cityId: city.id });
}
