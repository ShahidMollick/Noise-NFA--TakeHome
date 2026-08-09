import Link from "next/link";
import { cookies } from "next/headers";
import { currentDay } from "@/db";
import { getParticipant } from "@/db/participant";
import { dataProvenance } from "@/health/compute";
import {
  GlyphChart,
  GlyphDefs,
  GlyphRun,
  Glow,
  Logo,
} from "@/components/brand";

export const dynamic = "force-dynamic";

/* ════════════════════════════════════════════════════════════════
   THE DOOR

   Two audiences, one system, and almost nothing in common between
   what they need on screen. A participant should never see an
   archetype key; an operator should never click through a consumer
   onboarding to reach a kill decision. So the split happens before
   either app loads, rather than being negotiated inside a shared
   layout.
   ════════════════════════════════════════════════════════════════ */

export default async function DoorPage() {
  const uid = (await cookies()).get("nfa_uid")?.value;
  const me = uid ? getParticipant(uid) : null;
  const { realUsers, simUsers } = dataProvenance();

  return (
    <>
      <Glow tone="slate" />
      <GlyphDefs />
      <main className="above mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-12 px-6 py-16">
        <header className="text-center">
          <div className="flex justify-center">
            <Logo size={62} />
          </div>
          <h1 className="display mt-7 text-[2.5rem] sm:text-[3.25rem]">
            Who&apos;s here?
          </h1>
          <p className="muted mx-auto mt-3 max-w-md text-sm">
            The same engine serves both sides. One of you joins challenges; the
            other decides which challenges deserve to exist.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <Link
            href={me ? "/today" : "/onboarding"}
            className="tile group flex flex-col p-6 transition-transform duration-200 hover:-translate-y-0.5"
          >
            <span
              className="grid h-11 w-11 place-items-center rounded-2xl"
              style={{
                background:
                  "linear-gradient(160deg, rgba(96,165,250,.24), rgba(37,99,235,.06))",
                border: "1px solid rgba(96,165,250,.26)",
              }}
            >
              <GlyphRun />
            </span>
            <div className="eyebrow mt-5" style={{ color: "var(--sky)" }}>
              I&apos;m here to train
            </div>
            <div className="mt-1.5 text-lg font-semibold tracking-tight">
              {me ? "Open my challenges" : "Start a challenge"}
            </div>
            <p className="muted mt-2 flex-1 text-sm">
              A fresh set of challenges built for your city and this week. Join
              one and it tracks you day by day against your own baseline —
              never against anyone else&apos;s.
            </p>
            <div className="faint mt-5 text-xs">
              {me
                ? `Signed in · ${me.cityId}`
                : "About twenty seconds to set up"}
            </div>
          </Link>

          <Link
            href="/ops"
            className="tile group flex flex-col p-6 transition-transform duration-200 hover:-translate-y-0.5"
          >
            <span
              className="grid h-11 w-11 place-items-center rounded-2xl"
              style={{
                background:
                  "linear-gradient(160deg, rgba(255,255,255,.13), rgba(255,255,255,.02))",
                border: "1px solid rgba(255,255,255,.14)",
              }}
            >
              <GlyphChart />
            </span>
            <div className="eyebrow mt-5">I run the system</div>
            <div className="mt-1.5 text-lg font-semibold tracking-tight">
              Operator console
            </div>
            <p className="muted mt-2 flex-1 text-sm">
              Whether the challenges are building habits or just entertaining
              people for a week — with the decisions that follow from it, and
              the controls to act on them.
            </p>
            <div className="faint mt-5 text-xs">
              Day {currentDay()} · {realUsers} real ·{" "}
              {simUsers.toLocaleString()} simulated
            </div>
          </Link>
        </div>

        <p className="faint mx-auto max-w-lg text-center text-xs">
          Everything a participant does moves the same funnel the operator
          reads. There is no privileged copy of the data — that is the only way
          the measurement means anything.
        </p>
      </main>
    </>
  );
}
