import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getChallenge,
  getParticipant,
  hasJoined,
  logDay,
} from "@/db/participant";
import { METRIC_META } from "@/domain/policy";

export async function POST(req: Request) {
  const uid = (await cookies()).get("nfa_uid")?.value;
  const me = uid ? getParticipant(uid) : null;
  if (!me) return NextResponse.json({ error: "not_onboarded" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const challenge = getChallenge(String(body.challengeId ?? ""));
  if (!challenge)
    return NextResponse.json({ error: "no_such_challenge" }, { status: 404 });
  if (!hasJoined(me.id, challenge.id))
    return NextResponse.json({ error: "not_joined" }, { status: 403 });

  const value = Number(body.value);
  if (!Number.isFinite(value) || value < 0)
    return NextResponse.json({ error: "bad_value" }, { status: 400 });

  /* A sanity ceiling on self-reported input. Not a safety rule — the
     safety rules live in the policy layer and apply to what we ASK of
     someone, not to what they report doing — but a fat-fingered 90,000
     minutes would poison the overshoot guardrail for the whole
     archetype. */
  const meta = METRIC_META[challenge.metric];
  const absurd = meta.safeCeiling * 10;
  if (value > absurd)
    return NextResponse.json(
      { error: "implausible", limit: absurd },
      { status: 400 },
    );

  const result = logDay(me.id, challenge, value);
  if (!result.ok)
    return NextResponse.json({ error: result.reason }, { status: 409 });

  return NextResponse.json(result);
}
