import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getChallenge,
  getParticipant,
  joinChallenge,
  leaveChallenge,
} from "@/db/participant";
import { validate } from "@/domain/policy";

export async function POST(req: Request) {
  const uid = (await cookies()).get("nfa_uid")?.value;
  const me = uid ? getParticipant(uid) : null;
  if (!me) return NextResponse.json({ error: "not_onboarded" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const challenge = getChallenge(String(body.challengeId ?? ""));
  if (!challenge)
    return NextResponse.json({ error: "no_such_challenge" }, { status: 404 });

  /* Leaving deletes the activity log too. A half-finished attempt that
     lingers in the funnel would read as someone who joined and failed
     to activate — the exact signal the kill rule acts on — so an
     explicit exit must not look like a failure to start. */
  if (body.leave) {
    leaveChallenge(me.id, challenge.id);
    return NextResponse.json({ ok: true, joined: false });
  }

  /* The same gate the generator passes through, re-run against THIS
     participant's declared constraints. The slate is shared, so a
     challenge that is safe in general can still be one we are not
     willing to set for someone recovering from an injury — and that
     has to be enforced here, not only hidden in the UI. */
  const check = validate(challenge, me.constraints);
  if (!check.ok)
    return NextResponse.json(
      { error: "not_suitable", reason: check.violations[0] },
      { status: 403 },
    );

  const joinedDay = joinChallenge(me.id, challenge.id);
  return NextResponse.json({ ok: true, joined: true, joinedDay });
}
