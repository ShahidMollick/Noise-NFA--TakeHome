import { NextResponse } from "next/server";
import { advanceDay, currentDay } from "@/db";

/* The world clock is simulated so a 14-day challenge can be watched
   end to end without waiting a fortnight. It belongs to the operator
   rather than the participant: moving it changes what every funnel on
   the dashboard is measuring, which is not a control to hand to
   someone mid-streak. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const by = Number(body.advance ?? 1);
  if (!Number.isInteger(by) || Math.abs(by) > 60)
    return NextResponse.json({ error: "bad_step" }, { status: 400 });

  const was = currentDay();
  return NextResponse.json({ ok: true, was, day: advanceDay(by) });
}
