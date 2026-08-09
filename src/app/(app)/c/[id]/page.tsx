import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/db";
import {
  getChallenge,
  getParticipant,
  hasJoined,
  progressFor,
} from "@/db/participant";
import { MECHANIC_BY_ID } from "@/domain/mechanics";
import {
  METRIC_META,
  MAX_RAMP_PCT,
  declaredBaseline,
  hasRamp,
  rampSchedule,
  targetForDay,
  validate,
} from "@/domain/policy";
import {
  calibrationHint,
  calibrationSentence,
  dailyAskConcrete,
  qualifyingHint,
  ruleStatus,
  targetSentence,
  whatYouDo,
  type Progress,
} from "@/domain/progress";
import { Flame, Glow, Ring } from "@/components/brand";
import { DayGrid } from "../../_components/DayGrid";
import { JoinButton } from "../../_components/JoinButton";
import { LogControl } from "../../_components/LogControl";

export const dynamic = "force-dynamic";

type Stored = NonNullable<ReturnType<typeof getChallenge>>;

export default async function ChallengePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const uid = (await cookies()).get("nfa_uid")!.value;
  const me = getParticipant(uid)!;
  const challenge = getChallenge(id);
  if (!challenge) notFound();

  const joined = hasJoined(me.id, challenge.id);
  const fit = validate(challenge, me.constraints);

  if (!joined) {
    return (
      <>
        <Glow tone="blue" />
        <Preview
          challenge={challenge}
          blocked={fit.ok ? null : fit.violations[0]}
          baseline={declaredBaseline(challenge.metric, me.activityLevel)}
        />
      </>
    );
  }

  const joinedDay = (
    db()
      .prepare(
        "SELECT joined_day FROM joins WHERE user_id = ? AND challenge_id = ?",
      )
      .get(me.id, challenge.id) as { joined_day: number }
  ).joined_day;

  const progress = progressFor(me.id, challenge, joinedDay);

  /* A streak challenge gets the gold treatment throughout — it is a
     different emotional object from a consistency challenge, and the
     product should not pretend otherwise. */
  return (
    <>
      <Glow tone={progress.isStreakRule ? "gold" : "blue"} />
      <Tracker challenge={challenge} progress={progress} />
    </>
  );
}

/* ── Before you join ────────────────────────────────────────────
   Every number a participant is about to be held to, stated up front.

   The order below is the order the questions arrive in: what would I
   be doing, how much is that for me, what does finishing take, what
   happens if I do. The screen used to answer the second question last
   and in the smallest type on the page — the whole explanation of
   where the number comes from sat under the fold, beneath a table that
   restated the daily ask a reader had already met twice.

   It also never showed a number. A page about a goal, with no figure
   on it anywhere: the ask was stated three times and always as a
   percentage of something the reader does not know about themselves. */
function Preview({
  challenge,
  blocked,
  baseline,
}: {
  challenge: Stored;
  blocked: string | null;
  /** Their own starting number, from the onboarding declaration.
   *  Null if they skipped the question. */
  baseline: number | null;
}) {
  const meta = METRIC_META[challenge.metric];
  const relative =
    challenge.target.kind === "relative_to_baseline" ? challenge.target : null;
  const baselineDays = relative?.baselineDays ?? 0;

  /* Two realistic normal days, to bracket a reader we know nothing
     about. The point isn't precision — it's that someone can find
     themselves between the two rows instead of trying to picture an
     abstraction. Only used when they declined to tell us; once they
     have, bracketing them is a worse answer than answering. */
  const [low, high] =
    challenge.metric === "active_minutes" ? [15, 40] : [4000, 10000];

  const mine = relative && baseline !== null
    ? targetForDay(challenge, 0, baseline).value
    : null;

  return (
    <div className="above space-y-6">
      <Link href="/discover" className="faint text-xs">
        ← This week
      </Link>

      <header>
        <div className="eyebrow" style={{ color: "var(--sky)" }}>
          {meta.purpose}
        </div>
        <h1 className="display mt-1 text-[1.85rem]">{challenge.name}</h1>
        <p className="muted mt-2.5 text-sm">{challenge.pitch}</p>
        <p className="mt-2.5 text-xs" style={{ color: "var(--muted)" }}>
          <span className="faint">Good if </span>
          {MECHANIC_BY_ID[challenge.mechanic].fitLine}
        </p>
      </header>

      {challenge.reshapeNotice && (
        <div
          className="rounded-2xl p-4 text-sm"
          style={{
            background: "rgba(251,191,36,.07)",
            borderLeft: "3px solid var(--gold)",
          }}
        >
          <div className="eyebrow" style={{ color: "var(--gold)" }}>
            We changed what you asked for
          </div>
          <p className="muted mt-1.5">{challenge.reshapeNotice}</p>
        </div>
      )}

      {/* What you'd actually be doing, before any machinery. This is
          the only question a person has at this point, and the screen
          used to answer it with "Active minutes, set from your own
          baseline" — accurate, and impossible to act on. */}
      <section className="panel p-5">
        <div className="eyebrow">What you do</div>
        <p className="mt-2 text-sm">{whatYouDo(challenge.metric)}</p>
      </section>

      {/* The size of the ask, as a figure rather than as a ratio. A
          percentage is the mechanism; the number of minutes is the
          goal, and only one of the two can be pictured by someone who
          has never seen their own weekly average. */}
      {relative && (
        <section className="panel p-5">
          <div className="eyebrow" style={{ color: "var(--sky)" }}>
            What that comes to
          </div>
          {/* Answer the question if we can; bracket it if we can't.
              Someone who told us how much they move at onboarding gets
              their own figure here from day one — the whole point of
              asking. Someone who skipped it still gets two realistic
              days to place themselves between, which is what this
              screen did for everybody before the question existed. */}
          {mine !== null ? (
            <div className="mt-3 flex items-baseline justify-between gap-3">
              <span className="muted text-sm">Your goal, most days</span>
              <span className="num text-2xl font-semibold">
                {mine.toLocaleString()} {meta.unit}
              </span>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {[low, high].map((normal) => (
                <div
                  key={normal}
                  className="flex items-baseline justify-between gap-3 text-sm"
                >
                  <span className="muted">
                    A normal day of {normal.toLocaleString()} {meta.unit}
                  </span>
                  <span className="num font-semibold">
                    {Math.round(
                      normal * (1 + relative.deltaPct),
                    ).toLocaleString()}{" "}
                    {meta.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p
            className="muted mt-4 border-t pt-3 text-sm"
            style={{ borderColor: "var(--line)" }}
          >
            {mine !== null ? (
              <>
                That comes from what you told us about a normal day, plus{" "}
                {Math.round(relative.deltaPct * 100)}%. Your first{" "}
                {baselineDays} days measure you properly and adjust it either
                way —{" "}
                <strong className="text-[var(--text)]">
                  and those days count toward the rule too
                </strong>
                , so nothing is on hold while it measures.
              </>
            ) : (
              <>
                Your first {baselineDays} days set which of those you are. The
                app watches what you actually do, then puts your daily goal{" "}
                {Math.round(relative.deltaPct * 100)}% above it —{" "}
                <strong className="text-[var(--text)]">
                  and those days count toward the rule too
                </strong>
                , so nothing is on hold while it measures.
              </>
            )}
          </p>
          <p className="faint mt-2 text-xs">
            Never more than {Math.round(MAX_RAMP_PCT * 100)}% above your own
            normal, whatever the challenge is called.
          </p>
        </section>
      )}

      {/* Duration used to have its own row here. It was already in the
          finish rule's sentence — "any 4 of 7 days" — so the row was
          the third place on one screen where the same fact appeared. */}
      <section className="panel divide-y" style={{ borderColor: "var(--line)" }}>
        <Row label="Each day" value={dailyAskConcrete(challenge, baseline)} />
        <Row label="To finish" value={challenge.completionRule.humanReadable} />
      </section>

      {hasRamp(challenge.completionRule) && (
        <section className="panel p-5">
          <div className="eyebrow" style={{ color: "var(--orange)" }}>
            Progression
          </div>
          <h2 className="mt-1.5 text-sm font-semibold">
            It gets harder, by a little
          </h2>
          <p className="muted mt-2 text-sm">
            The daily target steps up{" "}
            {Math.round((challenge.completionRule.weeklyRampPct ?? 0) * 100)}%
            each week, and stops climbing once it reaches the +20% ceiling. No
            week will surprise you.
          </p>
        </section>
      )}

      {/* The page explained the rules in detail and never said what
          finishing was for. No badge, no outcome, no "then what" — so
          the last thing a reader met before the button was a caveat.
          There are no badges in this product and inventing one here
          would be a promise nothing keeps, so this says the true
          thing: completions are what the generator learns from. */}
      <section className="panel p-5">
        <div className="eyebrow">If you finish</div>
        <p className="muted mt-2 text-sm">
          It moves to Finished on your Today screen. And next Monday&apos;s four
          are picked partly from which challenges people actually completed
          rather than which ones read well — so finishing this one is a vote on
          the kind of challenge that gets built next.
        </p>
      </section>

      <div className="pt-1">
        {blocked ? (
          <div
            className="panel p-4 text-sm"
            style={{ borderColor: "rgba(251,191,36,.45)" }}
          >
            <div className="eyebrow" style={{ color: "var(--gold)" }}>
              Not a fit for you
            </div>
            <p className="muted mt-1.5">
              Based on what you told us at setup, we&apos;re not willing to set
              you this one — {blocked}.
            </p>
            <Link
              href="/discover"
              className="mt-3 inline-block text-xs"
              style={{ color: "var(--sky)" }}
            >
              See the others →
            </Link>
          </div>
        ) : (
          <JoinButton challengeId={challenge.id} joined={false} />
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-4 p-4 text-sm">
      <span className="faint w-24 shrink-0 text-xs">{label}</span>
      <span className="flex-1">{value}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3.5 text-center">
      <div className="faint text-[10px]">{label}</div>
      <div className="num mt-1 text-base font-semibold">{value}</div>
    </div>
  );
}

/* ── After you join ─────────────────────────────────────────────── */
function Tracker({
  challenge,
  progress: p,
}: {
  challenge: Stored;
  progress: Progress;
}) {
  const meta = METRIC_META[challenge.metric];
  const overall = p.requiredDays > 0 ? p.qualifyingDays / p.requiredDays : 0;
  const streak = p.isStreakRule;

  return (
    <div className="above space-y-5">
      <Link href="/today" className="faint text-xs">
        ← Today
      </Link>

      {/* HERO. A streak is a number you feel; a consistency challenge is
          a count you read. They get different heroes. */}
      <header className="pt-2 text-center">
        {streak ? (
          <>
            <div className="flex justify-center">
              <Flame size={44} />
            </div>
            <div
              className="num mt-1 text-[4.25rem] leading-none font-bold"
              style={{
                color: "#ffffff",
                textShadow: "0 0 44px rgba(251,191,36,.45)",
              }}
            >
              {p.currentStreak}
            </div>
            <div
              className="mt-1 text-sm font-semibold"
              style={{ color: "var(--gold)" }}
            >
              Day streak
            </div>
          </>
        ) : (
          <div className="flex justify-center">
            <Ring
              pct={overall}
              size={124}
              stroke={10}
              label={`${p.qualifyingDays}`}
              sublabel={`of ${p.requiredDays} days`}
              tone={p.complete ? "var(--green)" : "var(--sky)"}
            />
          </div>
        )}

        <h1 className="mt-4 text-base font-semibold tracking-tight">
          {challenge.name}
        </h1>
        <p className="faint mt-1 text-xs">
          {p.phase === "upcoming"
            ? `Starts in ${-p.dayIndex} day${p.dayIndex === -1 ? "" : "s"}`
            : p.phase === "ended"
              ? "Finished"
              : `Day ${p.dayIndex + 1} of ${challenge.durationDays}`}
        </p>
      </header>

      {/* The floating stat strip, straight from the streak screen. */}
      <div className="stat-strip">
        <Stat
          label={streak ? "Longest" : "Days done"}
          value={streak ? `${p.longestStreak}` : `${p.qualifyingDays}`}
        />
        <Stat label="To finish" value={`${p.requiredDays}`} />
        <Stat
          label={streak ? "Freezes left" : "Spare left"}
          value={`${Math.max(0, p.restAllowance - p.restUsed)}`}
        />
      </div>

      {p.phase === "ended" ? (
        <Outcome challenge={challenge} progress={p} />
      ) : p.phase === "upcoming" ? (
        <div className="panel p-5 text-sm">
          <p className="muted">
            You&apos;re in. Nothing to do until it opens.
          </p>
        </div>
      ) : (
        <section className="panel p-5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="eyebrow">Today</span>
            {/* "Still measuring you" is true throughout the calibration
                window, but it is only the HEADLINE for someone who has
                no goal yet. A participant who declared their normal at
                onboarding is aiming at a real number today and merely
                having it checked, so the chip softens rather than
                announcing that nothing has started. */}
            {p.phase === "calibrating" && (
              <span
                className="chip"
                style={{
                  borderColor: "rgba(96,165,250,.4)",
                  color: "var(--sky)",
                }}
              >
                {p.today?.target.isProvisional
                  ? "Setting your goal"
                  : "Fine-tuning your goal"}
              </span>
            )}
          </div>

          {p.today && (
            <>
              {/* A calibration day is scored like every other day, so
                  showing "—" over "just log what you actually do" was
                  the app holding a bar up and declining to say where
                  it was. The number below is the same one the scoring
                  uses, on every day of the challenge. */}
              <div className="num mt-3 text-3xl font-semibold">
                {p.today.target.isProvisional
                  ? calibrationSentence(challenge.metric, p.today.target.value)
                  : targetSentence(challenge, p.today.target)}
              </div>

              <p className="muted mt-2 text-xs">
                {p.today.target.isProvisional
                  ? calibrationHint(
                      challenge.metric,
                      p.baselineDays,
                      p.today.target.value,
                    )
                  : qualifyingHint(
                      challenge.metric,
                      p.today.target.value,
                      p.effectiveBaseline,
                    )}
              </p>

              {p.today.target.rampCapped && (
                <p className="faint mt-1 text-xs">
                  This is the ceiling — the weekly step-up has stopped here on
                  purpose.
                </p>
              )}

              <div className="mt-4">
                <LogControl
                  challengeId={challenge.id}
                  metric={challenge.metric}
                  target={p.today.target.value}
                  unit={meta.unit}
                  loggedValue={p.today.logged?.value ?? null}
                  calibrating={p.today.target.isProvisional}
                />
              </div>
            </>
          )}
        </section>
      )}

      <section className="panel p-5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="eyebrow">Your days</span>
          <span className="muted text-xs">{ruleStatus(p)}</span>
        </div>
        <div className="mt-4">
          <DayGrid progress={p} />
        </div>

        {/* Two different sentences, because they are two different
            facts. A measured baseline is something the app found out;
            a declared one is something the participant said. Printing
            "your measured baseline came out at 6,000" over a figure
            they typed in themselves would be the app taking credit for
            an answer it was handed. */}
        {p.baseline !== null ? (
          <p
            className="muted mt-4 border-t pt-3 text-xs"
            style={{ borderColor: "var(--line)" }}
          >
            Your measured baseline came out at{" "}
            <strong className="text-[var(--text)]">
              {Math.round(p.baseline).toLocaleString()} {meta.unit}
            </strong>{" "}
            a day. Everything since is set from that.
          </p>
        ) : (
          p.declaredBaseline !== null && (
            <p
              className="muted mt-4 border-t pt-3 text-xs"
              style={{ borderColor: "var(--line)" }}
            >
              Working from the{" "}
              <strong className="text-[var(--text)]">
                {Math.round(p.declaredBaseline).toLocaleString()} {meta.unit}
              </strong>{" "}
              a day you told us about. These first {p.baselineDays} days
              measure it properly and will move it either way.
            </p>
          )
        )}
      </section>

      {hasRamp(challenge.completionRule) && p.effectiveBaseline !== null && (
        <section className="panel p-5">
          <span className="eyebrow">Where it goes</span>
          <div className="mt-3 space-y-2.5">
            {rampSchedule(challenge, p.effectiveBaseline).map((w) => {
              const now = Math.floor(Math.max(0, p.dayIndex) / 7) === w.week;
              return (
                <div
                  key={w.week}
                  className="flex items-center justify-between text-sm"
                  style={{ color: now ? "var(--text)" : "var(--muted)" }}
                >
                  <span className="text-xs">
                    Week {w.week + 1}
                    {now && (
                      <span style={{ color: "var(--sky)" }}> · now</span>
                    )}
                  </span>
                  <span className="num text-xs">
                    {w.value.toLocaleString()} {meta.unit}
                    {w.capped && <span className="faint"> capped</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!p.stillPossible && !p.complete && (
        <div className="panel p-5 text-sm">
          <p className="muted">
            The finish line for this one is out of reach now — there aren&apos;t
            enough days left. Nothing is lost: keep logging if it&apos;s useful,
            or start something that fits your week better.
          </p>
          <Link
            href="/discover"
            className="mt-3 inline-block text-xs"
            style={{ color: "var(--sky)" }}
          >
            See this week&apos;s challenges →
          </Link>
        </div>
      )}

      <JoinButton challengeId={challenge.id} joined />
    </div>
  );
}

/* The end of a challenge is the most important screen in the product.
   Repeat rate is the north star — whether someone comes back for
   another one — and it is decided in the ten seconds after a challenge
   ends. So this screen closes the loop and immediately opens the next,
   whether they finished or not. */
function Outcome({
  challenge,
  progress: p,
}: {
  challenge: Stored;
  progress: Progress;
}) {
  return (
    <section
      className="panel p-5"
      style={{
        borderColor: p.complete ? "rgba(34,197,94,.45)" : "var(--line)",
      }}
    >
      <h2 className="text-base font-semibold tracking-tight">
        {p.complete
          ? "You finished it"
          : `You showed up ${p.qualifyingDays} day${p.qualifyingDays === 1 ? "" : "s"}`}
      </h2>
      <p className="muted mt-2 text-sm">
        {p.complete
          ? `${p.qualifyingDays} qualifying days out of ${challenge.durationDays}, against a bar of ${p.requiredDays}.`
          : `The bar was ${p.requiredDays} of ${challenge.durationDays}. You didn't clear it this time — but ${p.qualifyingDays} days is ${p.qualifyingDays} days, and that's the part that carries over.`}
      </p>
      <Link href="/discover" className="cta mt-4 block py-3 text-center text-sm">
        Pick your next one
      </Link>
    </section>
  );
}
