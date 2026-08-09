import { NextResponse } from "next/server";
import { clearOverride, setOverride, type OverrideDecision } from "@/db/repo";

const ALLOWED: OverrideDecision[] = [
  "force_retire",
  "force_keep",
  "promote",
  "demote",
  "acknowledge_safety",
];

/* An operator decision changes what the generator produces next week.
   It is recorded with the day it was taken and a free-text note,
   because the interesting overrides are the ones the data did not
   justify — and in three weeks nobody will remember why. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const key = String(body.archetypeKey ?? "");
  if (!key) return NextResponse.json({ error: "missing_key" }, { status: 400 });

  if (body.clear) {
    clearOverride(key);
    return NextResponse.json({ ok: true, cleared: true });
  }

  const decision = String(body.decision ?? "") as OverrideDecision;
  if (!ALLOWED.includes(decision))
    return NextResponse.json({ error: "bad_decision" }, { status: 400 });

  const note = body.note ? String(body.note).slice(0, 400) : null;
  setOverride(key, decision, note);
  return NextResponse.json({ ok: true, decision });
}
