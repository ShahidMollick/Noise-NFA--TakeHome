import Link from "next/link";
import { cookies } from "next/headers";
import { getParticipant, myChallenges } from "@/db/participant";
import { cityById } from "@/domain/context";
import { METRIC_META } from "@/domain/policy";
import {
  calibrationSentence,
  ruleStatus,
  targetSentence,
} from "@/domain/progress";
import { Flame, Glow, Ring } from "@/components/brand";
import { LogControl } from "../_components/LogControl";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const uid = (await cookies()).get("nfa_uid")!.value;
  const me = getParticipant(uid)!;
  const city = cityById(me.cityId);
  const all = myChallenges(me.id);

  const live = all.filter(
    (c) => c.progress.phase === "active" || c.progress.phase === "calibrating",
  );
  const upcoming = all.filter((c) => c.progress.phase === "upcoming");
  const done = all.filter((c) => c.progress.phase === "ended");

  const todo = live.filter((c) => !c.progress.today?.logged).length;
  const bestStreak = Math.max(0, ...live.map((c) => c.progress.currentStreak));

  return (
    <>
      <Glow tone="blue" />
      <div className="above space-y-5">
        <header className="flex items-end justify-between gap-4">
          <div>
            <h1 className="display text-[2rem]">Today</h1>
            <p className="muted mt-1 text-sm">
              {live.length === 0
                ? city
                  ? `${city.name} · nothing running`
                  : "Nothing running"
                : todo === 0
                  ? "Everything logged. That's the day."
                  : `${todo} left to log`}
            </p>
          </div>
          {bestStreak > 0 && (
            <span
              className="chip"
              style={{
                borderColor: "rgba(251,191,36,.4)",
                color: "var(--gold)",
              }}
            >
              <Flame size={13} />
              {bestStreak}
            </span>
          )}
        </header>

        {all.length === 0 && (
          <div className="tile p-6">
            <h2 className="text-base font-semibold tracking-tight">
              Nothing yet
            </h2>
            <p className="muted mt-2 text-sm">
              Challenges here are built around your city and this week, and
              every target is set from your own baseline rather than a number
              someone picked for the average person.
            </p>
            <Link
              href="/discover"
              className="cta mt-5 block py-3 text-center text-sm"
            >
              See this week&apos;s challenges
            </Link>
          </div>
        )}

        {live.map(({ challenge, progress: p }) => {
          const meta = METRIC_META[challenge.metric];
          const logged = p.today?.logged ?? null;
          const todayPct = logged ? Math.min(1, logged.pctOfTarget) : 0;
          const doneToday = Boolean(logged?.isQualifying);

          return (
            <section key={challenge.id} className="panel p-5">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/c/${challenge.id}`}
                    className="text-base font-semibold tracking-tight hover:text-[var(--sky)]"
                  >
                    {challenge.name}
                  </Link>
                  <p className="muted mt-1 text-xs">
                    Day {p.dayIndex + 1} of {challenge.durationDays} ·{" "}
                    {ruleStatus(p)}
                  </p>

                  {p.isStreakRule && p.currentStreak > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <span
                        className="chip"
                        style={{
                          borderColor: "rgba(251,191,36,.4)",
                          color: "var(--gold)",
                        }}
                      >
                        <Flame size={12} />
                        {p.currentStreak}-day streak
                      </span>
                      {p.restAllowance - p.restUsed > 0 && (
                        <span
                          className="chip"
                          style={{
                            borderColor: "rgba(96,165,250,.35)",
                            color: "var(--sky)",
                          }}
                        >
                          ❄ {p.restAllowance - p.restUsed} left
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <Ring
                  pct={todayPct}
                  size={64}
                  stroke={6}
                  label={doneToday ? "✓" : `${Math.round(todayPct * 100)}%`}
                  tone={doneToday ? "var(--green)" : "var(--sky)"}
                />
              </div>

              <div
                className="mt-5 border-t pt-4"
                style={{ borderColor: "var(--line)" }}
              >
                {/* A calibration day counts toward the rule like any
                    other, so it gets a number here too. Hiding it while
                    still scoring it was the app keeping a bar to
                    itself — see calibrationBar in domain/progress.

                    The branch is on isProvisional, not on the phase.
                    Someone who told us how much they move at onboarding
                    has a real goal from day one and is still, quietly,
                    being measured — "Setting your goal" would be true of
                    the machinery and wrong about their day. Only a
                    participant who declared nothing sees the provisional
                    framing, because only they have nothing to aim at. */}
                {(() => {
                  const provisional = p.today?.target.isProvisional ?? false;
                  return (
                    <>
                      <div className="mb-3 flex items-baseline justify-between gap-3">
                        <span className="eyebrow">
                          {provisional ? "Setting your goal" : "Today's goal"}
                        </span>
                        {p.today && (
                          <span className="num text-lg font-semibold">
                            {provisional
                              ? calibrationSentence(
                                  challenge.metric,
                                  p.today.target.value,
                                )
                              : targetSentence(challenge, p.today.target)}
                          </span>
                        )}
                      </div>

                      {p.today && (
                        <LogControl
                          challengeId={challenge.id}
                          metric={challenge.metric}
                          target={p.today.target.value}
                          unit={meta.unit}
                          loggedValue={logged?.value ?? null}
                          calibrating={provisional}
                        />
                      )}
                    </>
                  );
                })()}
              </div>
            </section>
          );
        })}

        {upcoming.map(({ challenge, progress: p }) => (
          <Link
            key={challenge.id}
            href={`/c/${challenge.id}`}
            className="panel block p-5"
          >
            <div className="text-sm font-semibold tracking-tight">
              {challenge.name}
            </div>
            <p className="muted mt-1 text-xs">
              Starts in {-p.dayIndex} day{p.dayIndex === -1 ? "" : "s"}
            </p>
          </Link>
        ))}

        {/* The repeat prompt. Whether someone comes back after one
          challenge ends is the single thing this product is betting on,
          so a finished challenge never just sits there greyed out. */}
        {done.length > 0 && (
          <section className="space-y-3 pt-2">
            <div className="rule-label">Finished</div>
            {done.map(({ challenge, progress: p }) => (
              <Link
                key={challenge.id}
                href={`/c/${challenge.id}`}
                className="panel flex items-center gap-4 p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold tracking-tight">
                    {challenge.name}
                  </div>
                  <div className="muted mt-0.5 text-xs">
                    {p.complete
                      ? "Finished"
                      : `${p.qualifyingDays} of ${p.requiredDays} days`}
                  </div>
                </div>
                <span
                  className="chip shrink-0"
                  style={{
                    borderColor: p.complete
                      ? "rgba(34,197,94,.45)"
                      : "var(--line)",
                    color: p.complete ? "var(--green)" : "var(--muted)",
                  }}
                >
                  {p.complete ? "Done" : "Ended"}
                </span>
              </Link>
            ))}
            <Link
              href="/discover"
              className="cta block py-3 text-center text-sm"
            >
              Start another
            </Link>
          </section>
        )}
      </div>
    </>
  );
}
